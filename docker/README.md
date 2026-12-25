# docker/ — Percussion CMS Dev/Test Stack

This directory holds the docker-compose stack, operator-facing control scripts, and container entrypoints for the cms-dts **dev** environment and the **install matrix smoke** harness (#1500).

Per spec 994 (`specs/994-python-build-scripts/spec.md`): the original `.sh` wrappers around these scripts have been removed (FR-004). Windows, Linux, and macOS operators now invoke the Python entry points identically (`python3 scripts/<name>.py` or `python3 docker/scripts/<name>.py`).

## Credentials (no secrets in compose)

DB passwords are **not** hardcoded in `docker-compose.yml`. Copy the example env file and set local-only values:

```bash
cp .env.compose.example .env.compose
# edit MYSQL_*/POSTGRES_*/MSSQL_*/ORACLE_* passwords as needed
docker compose --env-file .env.compose --profile postgres up -d
```

`.env.compose` is gitignored. Matrix install smoke loads the same file (or `--env-file`) so cell `DB_PASSWORD` matches the compose DB.

## Two stacks (do not confuse them)

|          Stack           |                                    Purpose                                    |                   How to run                    |
|--------------------------|-------------------------------------------------------------------------------|-------------------------------------------------|
| **Dev (`cms-dts`)**      | Day-to-day coding: host install bind-mounted, hot-deploy jars                 | `perc-devctl.py` + `scripts/install-cms-dev.py` |
| **Matrix install smoke** | Ephemeral silent install of **CMS and/or DTS** per DB, probe, record, destroy | `docker/scripts/matrix-install-smoke.py`        |

## Layout

|     Path      |                                                    Purpose                                                    |
|---------------|---------------------------------------------------------------------------------------------------------------|
| `cms/`        | Dockerfile + image for the long-lived cms-dts **dev** container                                               |
| `matrix/`     | Dockerfile + in-cell entrypoint for ephemeral install matrix cells                                            |
| `dev-data/`   | Persistent bind-mount volume (CMS install + DB) for **dev** only                                              |
| `entrypoint/` | Dev container service-start scripts (`install-update.py`)                                                     |
| `scripts/`    | Host-side operator control (`perc-devctl.py`, `matrix-install-smoke.py`, freeport helpers / concurrent smoke) |
| `logs/`       | Timestamped logs + matrix JSON results                                                                        |

## Host-side scripts

### `docker/scripts/perc-devctl.py`

Cross-platform replacement for the legacy `perc-devctl.sh`. The Python entry point exposes every subcommand the original `.sh` provided:

```
perc-devctl.py install [--reset] [--no-bootstrap] [--install-root <path>]
perc-devctl.py up [--build]
perc-devctl.py down [--volumes]
perc-devctl.py status
perc-devctl.py verify [--timeout-seconds N] [--interval-seconds N]
perc-devctl.py it-verify
perc-devctl.py deploy-jar --jar <path> [--target cms|dts|both|/abs/path] [--restart] [--verify]
perc-devctl.py verify-fix --jar <path> [--target ...] [--restart|--no-restart] [--timeout-seconds N]
perc-devctl.py logs-path
perc-devctl.py inspect-install
perc-devctl.py show-generated-passwords
# QA mode — H2-in-Docker CMS for Playwright (no host install) — #1827 / #1927
perc-devctl.py qa-up [--timeout-seconds N] [--skip-image-build] [--then-qa-deploy-webui] [--then-qa-deploy-war-jars] [--no-restart-jetty] [--with-dts] [--with-apache] [--with-openldap]
perc-devctl.py qa-preflight [--strict] [--no-content-hash]
perc-devctl.py qa-rebuild-chain [--skip-tests] [--dist-only] [--then-qa-up] [--then-qa-deploy-webui] [--skip-webui-deploy] [--dry-run]
perc-devctl.py qa-health [--timeout-seconds N] [--interval-seconds N] [--url URL] [--with-dts] [--with-apache] [--with-openldap]
perc-devctl.py qa-deploy-webui [--src DIR] [--container NAME]
perc-devctl.py qa-deploy-war-jars [--container NAME] [--dest PATH] [--restart-jetty]
perc-devctl.py qa-ldap-configure [--cell-suffix S] [--container NAME] [--ldap-container NAME] [--no-restart-jetty] [--dry-run]
perc-devctl.py qa-down [--container NAME]
# Frontend cell: qa-up --with-apache (implies --with-dts) adds the stock
# httpd:2.4 sidecar terminating 80/443 + DTS reverse proxy (#7323);
# qa-health --with-apache gates the vhost legs; qa-down removes the sidecar.
# LDAP fixture: qa-up --with-openldap adds the stock osixia/openldap:1.5.0
# sidecar on perc-matrix-net seeded from docker/openldap/seed.ldif (#9026);
# qa-health --with-openldap gates its health + bind/search; qa-down removes it.
# CMS-cell LDAP wiring: qa-ldap-configure points one suffix-scoped CMS cell
# at the sidecar (DirectorySet server config + secured-sections properties,
# in-cell detached Jetty restart, config backup) — issue #9059.
# Compose alternative: docker compose --profile openldap up -d openldap
# (service openldap, container percussion-openldap, host port QA_LDAP_HOST_PORT=1389).
perc-devctl.py qa-service-lifecycle [--product cms|dts] [--cell-suffix S] [--timeout-seconds N] [--install-timeout-seconds N] [--skip-image-build] [--keep] [--dry-run]
```

### OpenLDAP QA fixture (#9026)

`docker/scripts/qa_openldap_cell.py` owns the unprivileged OpenLDAP
sidecar for `perc-devctl.py qa-up --with-openldap` (stock
`osixia/openldap:1.5.0`, deterministic `docker/openldap/seed.ldif`,
healthcheck + manager bind/search gate, freeport publish, banner tokens
`QA_LDAP_HOST_PORT=` / `LDAP_URL=` / `LDAP_CONTAINER_URL=` /
`LDAP_CONTAINER:` / `LDAP_BASE_DN=` / `LDAP_ADMIN_DN=`). Compose profile
`openldap` exposes the same fixtures as service `openldap` /
`percussion-openldap`. Seed credentials are test-only fixtures; see
`modules/perc-qa-automation/README.md` → **OpenLDAP directory fixture
(#9026)** for startup and the Playwright surface spec. Container safety:
no `--privileged`, host namespaces, devices, or `/dev` /
`/sys/fs/cgroup` mounts (`assert_unprivileged_run_argv` fail-closed).
Unit tests (no Docker): `python -m pytest docker/scripts/test_qa_openldap_cell.py docker/scripts/test_perc_devctl.py -q`.

#### CMS-cell LDAP wiring (#9059)

`docker/scripts/qa_ldap_cms_config.py` + `perc-devctl.py qa-ldap-configure`
wire **one suffix-scoped** QA CMS cell to the sidecar: upserts the
`Authentications` manager bind, `DirectoryServices` directory (deep
from `ou=users`), `DirectorySet` directory set, `RoleServices` role
provider, `DirectoryConn` security-provider instance, and JNDI group
provider (`ou=groups`) into `rxconfig/Server/config.xml`; rewrites the
in-cell `perc-secured-sections.properties` copies that exist
(`(uid={0})` / `member={0}` filters for the seeded fixture); backs up
the previous server config in-cell as `config.xml.bak-qa-ldap`; then
restarts Jetty in-cell **detached** (`docker exec -d` StartJetty —
never foreground, never `docker restart`). Run it after
`qa-up --with-openldap`, then `qa-health`, then the live spec
`ldap-cms-cell-integration.spec.js` with `QA_LDAP_CMS_CONFIGURED=1`
(banner token; the manager password is never printed). Unit tests (no
Docker): `python -m pytest docker/scripts/test_qa_ldap_cms_config.py -q`.

#### Service-lifecycle cell — systemd units + systemctl (GH-7324)

`perc-devctl.py qa-service-lifecycle [--product cms|dts]` boots a
**systemd-as-PID-1** QA cell (`docker/matrix/Dockerfile.systemd`,
run **unprivileged** with a private cgroup namespace plus `SYS_ADMIN` —
`docker_run_systemd_argv()` fail-closed asserts `--cgroupns=private` is
present and `--privileged` / `--cgroupns=host` / host-cgroup or `/dev`
binds / `--device` are absent; never `--privileged`, never host cgroups
— in-container systemd only, never the host's), runs the silent installer via the normal path
(`cell-entrypoint.py --no-start`), checks the shipped service layout
(`jetty/service/` for CMS; `Deployment/Server/` role script + unit
template for DTS), installs the native service units via the shipped
installer scripts (`install-jetty-service.sh` / `DTSProductionService.sh`
`install --systemd` — the GH-962 / #1988 path, systemd-only since GH-1976), then drives the
test instance lifecycle with real `systemctl enable/start/stop/restart/
status` + `journalctl -u` assertions. It verifies the rendered unit's
`TimeoutStartUSec` (1800s) and runs a controlled 95s slow-start fixture
past systemd's 90s default timeout, then exercises `--initd` rejection
(GH-1976 systemd-only), a seeded legacy init.d-only → systemd migration on
install, uninstall with a no-leftover-units/links check,
before removing the cell. This is the agent-runnable soak target for
GH-1989 (owner decision 2026-12-14); bare-metal SELinux/AppArmor policy
validation remains release validation. Host systemd is structurally
untouched: every service-manager invocation is
`docker exec <perc-matrix-*-systemd cell>`.

```bash
python docker/scripts/perc-devctl.py qa-service-lifecycle --product cms
python docker/scripts/perc-devctl.py qa-service-lifecycle --product dts
```

`--cell-suffix` isolates the cell name for parallel shards (#6704);
`--keep` leaves the cell running for debugging (default removes it so no
units/links linger). Pure builders + the full sequence against a fake
docker runner live in `docker/scripts/qa_service_lifecycle.py`
(`docker/scripts/test_qa_service_lifecycle.py`).

**Context-aware readiness (GH-7332).** After every start/restart the probe
pairs the serving check with the `rhythmyx_ready` server.log
context-failure assessment (`assess_context_ready`): a running JVM with a
dead Rhythmyx Spring context fails the probe even when the legacy
`/Rhythmyx/login` URL answers 200 (the login JSP renders; only the form
POST fails). Any context-failure marker or server.log ERROR in the tail
fails the run with a `rhythmyx_context_failed` / `server_log_errors`
detail. The gate is CMS-only (server.log); DTS keeps the HTTP verdict.

**Strict-host-profile variance (GH-7332).** The ENTRYPOINT remounts
`/sys/fs/cgroup` rw in the container's private namespace. Docker hosts
enforcing the default `docker-default` AppArmor profile deny that mount
even with `SYS_ADMIN`, so the boot fails and the run fail-closes at
`wait-systemd` — never a false green. Such hosts may opt into the
narrowly-tailored profile at `docker/matrix/apparmor/perc-systemd-cell`
(load it on the host with `apparmor_parser -r`, then pass
`qa-service-lifecycle --apparmor-profile perc-systemd-cell`). The harness
refuses `unconfined` — no privileged fallbacks, never `--privileged`.

#### Rebuild-chain preflight (#2486 / #2532 / matrix wire-up #2531)

`perc-devctl.py qa-preflight [--strict]` (or the standalone `python3 docker/scripts/qa_preflight.py`) detects a **stale WebUI WAR** vs a freshly built sitemanage SNAPSHOT **before** `qa-up`. Without this gate, re-running only `sitemanage → install` and then `qa-up` leaves the old `sitemanage-*.jar` bundled inside the `perc-web-ui-*.war` (which `perc-distribution-tree` unpacks into `Rhythmyx/WEB-INF/lib`). The container then loads the stale classpath and the cycle / DI fix appears to regress even though the m2 snapshot is correct.

**Matrix CMS path (strict by default):** `matrix-install-smoke.py` runs the same preflight **before install/start** whenever `--product` includes `cms` (including GHA / operator matrix entrypoints that call the harness directly without `perc-devctl qa-up`). On `STALE` it exits with code `2` and prints `RESULT:FAIL STEP:matrix-preflight DETAIL:preflight_stale` — no cell is started. Opt out only when intentionally debugging:

```bash
python3 docker/scripts/matrix-install-smoke.py --product cms --db h2 --skip-preflight
```

DTS-only matrices (`--product dts`) skip this gate (no WebUI WAR on that path). See **Matrix install smoke** below for the full CLI matrix.

The preflight compares:

- `<m2>/com/percussion/sitemanage/sitemanage-*.jar` (`<m2>` = the Maven local repo, normally `~/.m2/repository`; see **Maven local repository resolution** below) — the freshly installed snapshot, and
- `WebUI/target/perc-web-ui-*.war` — the WAR whose `WEB-INF/lib/sitemanage-*.jar` the dist tree will unpack.
- Optionally a loose `sitemanage-*.jar` under `modules/perc-distribution-tree/target` when present.

**Content-hash mode (default, #2532):** SHA-256 of the m2 jar bytes is compared to the `WEB-INF/lib/sitemanage-*.jar` zip entry inside the WAR (streamed; no full WAR extract). When both hashes are available they are the **primary** signal:

- Hashes differ → `STALE: sitemanage content hash mismatch (m2 vs war)` even if mtimes look fresh (clock skew, cache restore, `touch`-only rebuilds).
- Hashes match → `FRESH` even if WAR mtime is older than m2 (mtime false positive).
- Hashes unavailable → fall back to WAR mtime vs m2 mtime (legacy #2486 behaviour).

Use `--no-content-hash` for mtime-only comparison. With `--strict`, STALE returns exit code `2`; without `--strict` it prints the same line and returns `0` so callers can log without blocking.

Matrix CMS cells always use the **strict** policy unless --skip-preflight is set.

`perc-devctl.py qa-up` auto-runs the same strict gate **before** the matrix run (#6739): stale WAR or poisoned SNAPSHOTs print `RESULT:FAIL STEP:qa-preflight DETAIL:qa_up_preflight_refused` and the cell never boots — cheaper than a 900s probe timeout on a Frankenstein cell. Bypass with `qa-up --skip-preflight` (known-stale debug only, not recommended); `--m2-root` and `--no-provenance` mirror the `qa-preflight` flags. `--dry-run` never checks.

### Maven local repository resolution (#6709)

`qa_preflight.py`, `hot-deploy-rhythmyx-war-jars.py` and `matrix-install-smoke.py` read SNAPSHOT jars from the **same Maven local repository `mvn` wrote to** (`docker/scripts/maven_local_repo.py`), not a hard-coded `~/.m2/repository`. First hit wins: `--m2-root`; `-Dmaven.repo.local=` in `MAVEN_ARGS` / `MAVEN_OPTS`; the same after sourcing the mavenrc files the POSIX `mvn` launcher sources (`/usr/local/etc/mavenrc`, `/etc/mavenrc`, `~/.mavenrc`; skipped when `MAVEN_SKIP_RC` is set) with the checkout root as cwd; `.mvn/maven.config`; `<localRepository>` in `~/.m2/settings.xml`; else `~/.m2/repository`.

#### Per-worktree local repositories (#6739)

`~/.m2-night` is still **shared across all night shards** on a host: the provenance guard flags cross-talk after the fact but nothing stops two shards building the same `8.2.0-SNAPSHOT` concurrently. Each shard should instead use its own repository **under the worktree**, so paths differ by construction:

```bash
# One time per shard checkout (portable: shutil copy, no rsync needed).
# Seeds third-party artifacts once; project SNAPSHOTs are rebuilt in place.
eval "$(python3 docker/scripts/maven_local_repo.py --repo-root .)"
echo "$MAVEN_ARGS"  # -Dmaven.repo.local=<this-worktree>/tmp/m2-worktree/repository ...
```

The directory is `<repo_root>/tmp/m2-worktree/repository` (`tmp/` is gitignored, so it never pollutes `git status` and vanishes with the worktree). Seeding copies **all** non-`SNAPSHOT` artifacts from the shared repository, which is typically **several GB per shard** — plan host disk accordingly when running many concurrent shards (`du -sh tmp/m2-worktree` to check). Re-running is a no-op once seeded (marker file). Export the printed `MAVEN_ARGS` in every shell that runs `mvnw` from the shard — including the host workflow that launches Work agents — and `qa-up`'s automatic strict preflight verifies the resolved repo before every boot.

Lane/shard seats created with plain `git worktree add` never inherit the launcher's `MAVEN_ARGS`/`NIGHT_M2_REPO`, so their `mvnw` still writes into the shared `~/.m2` (#6709). Those seats get the same isolation through the worktree seed step they already run:

```bash
# Same repo + export as above, combined with the AGENTS.local.md seed.
eval "$(python3 scripts/night-seed-worktree.py --m2 .)"
echo "$MAVEN_ARGS"  # -Dmaven.repo.local=<this-worktree>/tmp/m2-worktree/repository ...
```

`--m2` is opt-in (the plain seed stays a cheap metadata copy): `--m2-seed-from <repo>` overrides the seed source, `--no-m2-seed` creates the directory without copying. The step fails loudly (exit 1) when the helper cannot load, so a seat never mistakes an unisolated shell for an isolated one.

The printed line is POSIX-shell syntax (`sh` / `bash`, Git Bash / WSL on Windows — not `cmd` / PowerShell, where `MAVEN_ARGS` must be set by hand). It appends the per-worktree flag *after* any existing `MAVEN_ARGS`, so it wins when `MAVEN_ARGS` already carries a `-Dmaven.repo.local` (Maven honors the last token), and it stays valid when the worktree path contains whitespace (#6807).

The older per-host `~/.m2-night` recipe below still applies to the shared primary checkout; per-worktree repos take precedence whenever `MAVEN_ARGS` already carries `-Dmaven.repo.local` (first hit wins). `~/.m2/settings.xml` (servers / mirrors) still applies because Maven reads it from `user.home`, not from the local repo.

Per-host fallback (primary checkout only): isolate the opencode `night-issue-prs` worktrees (primary + shards) from a primary checkout on another branch with a cwd-scoped `~/.mavenrc` (machine-local — never commit a `.mvn/maven.config` for this, it would also redirect the primary checkout):

```sh
# ~/.mavenrc — sourced by `mvn` and `./mvnw` (and by the QA helpers above)
__night_home="$HOME/.m2-night"
if [ -f "$__night_home/enabled" ]; then
  case "$(pwd -P)/" in
    "$HOME/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs"*/*)
      case " ${MAVEN_ARGS:-} ${MAVEN_OPTS:-} " in
        *maven.repo.local*) ;;
        *) MAVEN_ARGS="-Dmaven.repo.local=$__night_home/repository -Dmaven.build.cache.location=$__night_home/build-cache${MAVEN_ARGS:+ $MAVEN_ARGS}"
           export MAVEN_ARGS ;;
      esac ;;
  esac
fi
unset __night_home
```

Seed the per-host isolated repo with third-party artifacts only (`python3 docker/scripts/maven_local_repo.py --repo-root <worktree>` does the equivalent portable copy, or `rsync -a --exclude='*-SNAPSHOT/' ~/.m2/repository/ ~/.m2-night/repository/`) so the first build does not re-download everything; project SNAPSHOTs are rebuilt in place. `~/.m2/settings.xml` (servers / mirrors) still applies because Maven reads it from `user.home`, not from the local repo.

**Rule: never `clean install` a non-base branch into the shared repo.** A branch build silently overwrites the `rest` / `sitemanage` `8.2.0-SNAPSHOT` jars every other cell boots from, and the victim cell then fails with Spring injection errors (`No qualifying bean`, `BeanDefinitionStoreException ... cannot be opened`) that look exactly like product defects — main-tip sources contain neither class (observed 2026-11-18/19, #6709). Either build branches only in an isolated local repo (above), or rebuild the base branch into the shared repo before anyone else's `qa-up`.

#### SNAPSHOT provenance guard (#6709)

`qa_preflight.py` also verifies the `rest` / `sitemanage` SNAPSHOT jars in the resolved local repo were built from **this checkout**: every `.class` entry whose top-level type has no `.java` source under `rest/src/main/java` (resp. `projects/sitemanage/src/main/java`, plus `target/generated-sources` when the module was built here) is **foreign** — the jar came from another branch's `clean install` into the shared repo. The report prints one `POISONED:` line per artifact (first 10 foreign classes + total count); `--strict` exits `2` when poisoned, `--no-provenance` skips the check (`perc-devctl.py qa-preflight` passes `--no-provenance` through). The lookup searches the standard Maven layout for groupId `com.percussion` (`com/percussion/rest/<version>/`, `com/percussion/sitemanage/<version>/`) plus an any-depth fallback for hosts carrying an extra nesting level — the stale-WAR `m2:` row uses the same fallback, so the preflight is no longer blind on those hosts. Root-cause note (#6740): the single-level `com/percussion/<artifact>/<version>/` tree **is** the standard groupPath/artifactId/version layout, not a flattened anomaly — `rest/pom.xml` inherits groupId `com.percussion` (artifactId `rest`), and no pom in the repo declares a `com.percussion.rest` groupId (a doubled `.../rest/rest/...` path would only be standard for such a groupId). Nothing needs to "produce" the single-level layout: `mvn install` writes it directly.

Manual runs stay available (qa-up runs the same strict gate automatically since #6739):

```bash
python3 docker/scripts/qa_preflight.py --strict
# or: python3 docker/scripts/perc-devctl.py qa-preflight --strict
```

Staleness traps that still need a manual eye (compounding #6709 recoveries):

- `perc-distribution-tree` **non-clean** `package` reuses previously unpacked deps from `target/` — after fixing `.m2`, the staged tree can still carry the poisoned jar. Only `clean package` re-resolves. Prefer `qa-rebuild-chain` (below), which always cleans.
- `WebUI/target/perc-web-ui-*.war` embeds `WEB-INF/lib/rest-*.jar` from whatever `.m2` held at war-build time. `unzip -l` on the WAR does **not** reveal nested-jar classes (only the nested jar's md5 tells); rebuild the WAR after the `.m2` fix and compare hashes.
- There is no `unzip` inside the cell images — in-cell jar forensics must use `python3 -c zipfile` (several negative "class absent" conclusions during the #6709 recovery were void until re-checked with python).

#### Rebuild-chain driver (#2533)

When preflight reports `STALE:` (or after any sitemanage / WebUI SNAPSHOT change that must land in the installer jar), run the portable driver instead of hand-typed `cd` + `mvnw` sequences:

```bash
# Plan only (prints PLANNED STEP:… ARGV:… and RESULT:OK; no Maven)
python3 docker/scripts/perc-devctl.py qa-rebuild-chain --dry-run

# Full chain: sitemanage clean install → WebUI package -DskipTests →
# license:aggregate-add-third-party (repo root, no -N; skipped when
# THIRD-PARTY-MAVEN.txt already exists) →
# secure-membership package (skipped when target/dependency exists) →
# perc-common-ui-bundle package (skipped when perc_common_ui.js exists; #4695) →
# modules/perc-distribution-tree clean package -DskipTests
python3 docker/scripts/perc-devctl.py qa-rebuild-chain --skip-tests

# Same via the standalone module (identical argv contract)
python3 docker/scripts/qa_rebuild_chain.py --skip-tests

# Installer packaging only (WAR inputs already fresh)
python3 docker/scripts/perc-devctl.py qa-rebuild-chain --dist-only

# Optional: rebuild then qa-up in one invocation (also copies
# WebUI/target/generated-webui/cm/modern into the cell — #3948)
python3 docker/scripts/perc-devctl.py qa-rebuild-chain --skip-tests --then-qa-up

# Post-jar: after rest/sitemanage SNAPSHOT copies on a running skip-image-build
# cell, copy the full modern SPA (not assets/ hashes only)
python3 docker/scripts/perc-devctl.py qa-deploy-webui
# or after a rebuild when the cell is already up:
python3 docker/scripts/perc-devctl.py qa-rebuild-chain --skip-tests --then-qa-deploy-webui
```

Cross-platform notes: each step `cwd`s into the module directory and invokes the **repo-root** `mvnw` / `mvnw.cmd` with `subprocess.run([...], shell=False)` (no shell quoting). Per-step and overall `RESULT:OK` / `RESULT:FAIL` lines are agent-parseable; Maven stdout/stderr goes under `docker/logs/`.

Run order recommended for agents and CI:

```bash
# 1) Detect stale WAR vs m2 sitemanage
python3 docker/scripts/perc-devctl.py qa-preflight --strict
# 2) If STALE / FAIL — drive the full Maven order (do not skip WebUI)
python3 docker/scripts/perc-devctl.py qa-rebuild-chain --skip-tests
# 3) Confirm fresh, then bring up QA H2 cell
python3 docker/scripts/perc-devctl.py qa-preflight --strict \
  && python3 docker/scripts/perc-devctl.py qa-up
# or matrix directly (preflight is built-in for --product cms):
python3 docker/scripts/matrix-install-smoke.py --product cms --db h2
```

Standalone (same flags):

```bash
python3 docker/scripts/qa_preflight.py --strict --repo-root .
# mtime-only fallback:
python3 docker/scripts/qa_preflight.py --strict --no-content-hash
```

Each subcommand writes full output to a timestamped file under `docker/logs/<label>-<ts>.log` and emits a single `RESULT:OK STEP:<label> LOG:<path>` (or `RESULT:FAIL`) line on stdout so agent workflows can parse the result without parsing free-form output.

#### Host ports / freeport (multi-worktree) — #2001 / #2005 / #2004

`perc-devctl.py` and `matrix-install-smoke.py` resolve published host ports via shared helpers in `docker/scripts/perc_host_ports.py` (cross-platform stdlib `socket` bind to port `0` — no Unix-only tooling):

1. **Env override** (wins):
   - Dev stack: `CMS_PORT`, `DTS_PORT` (compose already maps these), or full `VERIFY_CMS_URL` / `VERIFY_DTS_URL`
   - Compose DB host publishes: `MYSQL_PORT`, `POSTGRES_PORT`, `MSSQL_PORT`, `ORACLE_PORT` (compose maps `${*_PORT:-…}:container`)
   - QA / matrix CMS cell: `QA_CMS_HOST_PORT` or `CMS_HOST_PORT`
   - Matrix DTS cell: `DTS_HOST_PORT`
2. **Preferred baseline when free** on loopback: compose CMS `9992`, compose DTS `9980`, matrix/QA CMS `9993`, matrix DTS `9983`, MySQL `3306`, Postgres `5433`, SQL Server `1433`, Oracle `1521`
3. Else **ephemeral freeport** so a second worktree does not hit `address already in use`

Process-env pins override `.env.compose` / `.env.compose.example` defaults when `docker compose` interpolates host ports. **Container listen ports stay fixed** (MySQL `3306`, Postgres `5432`, SQL Server `1433`, Oracle `1521`); matrix cells reach DBs via Docker DNS on `perc-matrix-net`, not the host publish side.

**Discover allocated ports:**

- `perc-devctl.py up` prints `CMS_PORT=…`, `DTS_PORT=…`, `MYSQL_PORT` / `POSTGRES_PORT` / `MSSQL_PORT`, and the resolved `VERIFY_*_URL` lines
- `perc-devctl.py qa-up` prints `QA_CMS_HOST_PORT=…` and `TEST_CMS_URL=http://127.0.0.1:<port>`
- `matrix-install-smoke.py` pins `CMS_HOST_PORT` / `QA_CMS_HOST_PORT` / `DTS_HOST_PORT` for the cell it starts; probe URL and docker `-p` always use that same port. External DB cells also pin and print `MYSQL_PORT` / `POSTGRES_PORT` / `MSSQL_PORT` / `ORACLE_PORT` before compose up.

**Playwright / `TEST_CMS_URL` contract:**

|       Consumer        |                                                        Source of base URL                                                        |
|-----------------------|----------------------------------------------------------------------------------------------------------------------------------|
| After `qa-up`         | Use the printed `TEST_CMS_URL` (or `http://127.0.0.1:$QA_CMS_HOST_PORT`)                                                         |
| After matrix `--keep` | `http://127.0.0.1:$CMS_HOST_PORT` (export pinned by the harness)                                                                 |
| CI / local override   | Export `TEST_CMS_URL` **and** matching `QA_CMS_HOST_PORT` / `CMS_HOST_PORT` before `qa-up` so publish + probe + Playwright agree |

Do **not** hardcode `http://127.0.0.1:9993` in agent scripts — 9993 is only the preferred baseline when free. Pin ports across sessions by exporting those env vars before `up` / `qa-up` / `matrix-install-smoke` / `verify`. Tear-down (`down` / `qa-down` / cell destroy) frees the docker publish mapping; the host port itself is not reserved after the container exits.

**Host-side installer + MySQL freeport:** if `MYSQL_PORT` freeports away from `3306` and you run `scripts/install-cms-dev.py` against published MySQL on localhost, also set `PERC_DB_PORT` to the same host port (matrix cells do not need this — they use container DNS).

**Remaining multi-worktree gaps** (parent [#2001](https://github.com/intersoftdatalabs-in/percussioncms/issues/2001)): fixed compose `container_name` values still limit true concurrent full stacks (dev `up`, not QA cells — those are suffix-scoped since #6704, see below); freeport alone does not rename compose containers. Operator two-worktree checklist: [#2006](https://github.com/intersoftdatalabs-in/percussioncms/issues/2006) when present.

#### QA cell name suffix (parallel shards) — #6704

`qa-up` used to address one fixed cell (`perc-matrix-cms-h2`) and unconditionally `docker rm -f` it before `docker run`, so two `max_parallel_work=2` pilot shards in the same window deterministically killed each other's in-flight cell (last-writer-wins). Since #6704 every QA cell container name honors a **cell suffix**:

| Source | Example | Cell names |
|---|---|---|
| `--cell-suffix qa-a` (flag wins) | `qa-up --cell-suffix qa-a` | `perc-matrix-cms-h2-qa-a`, `perc-matrix-dts-h2-qa-a` |
| `PERC_QA_CELL_SUFFIX=qa-a` env | `export PERC_QA_CELL_SUFFIX=qa-a` | same as above |
| unset (default) | — | legacy fixed `perc-matrix-cms-h2`, `perc-matrix-dts-h2` |

Rules:

- The suffix sanitizes to `[a-z0-9-]` (lowercased, max 24 chars); blank stays legacy.
- Export the **same** suffix for the whole session (`qa-up` → `qa-health` → `qa-down`, plus `qa-deploy-*`, `qa-publish-fixture`, `qa-seed-widget-fixtures`): every default `--container` and every `docker port` / `docker exec` / `docker rm -f` resolves against it. An explicit `--container` still wins for one-off targeting.
- Parallel shards **must** use distinct suffixes (e.g. derived from the worktree or agent id). Two shards sharing a suffix (or both unset) keep the old last-writer-wins behavior by design — sequential re-runs in one shard rely on the pre-run `rm -f` to recycle their own cell.
- `qa-up` passes `--cell-suffix` explicitly to the child `matrix-install-smoke` run and exports `PERC_QA_CELL_SUFFIX`, so `matrix-install-smoke.py --product cms --db h2 --keep` started by hand with the same env/flag addresses the same cell.
- Host **ports** are unchanged (env pin → preferred → freeport, #2005); suffixes only scope names. Windows PowerShell equivalent: `$env:PERC_QA_CELL_SUFFIX="qa-a"`.

Concurrent two-cell proof (names, companion to Tier 2 Path B which covers ports):

```bash
# Terminal A — shard A cell (CMS-only example; add --with-dts for the DTS leg)
export PERC_QA_CELL_SUFFIX=shard-a
python docker/scripts/perc-devctl.py qa-up --skip-image-build
# QA_CONTAINER:perc-matrix-cms-h2-shard-a

# Terminal B — shard B cell while A is still up (mutual kill pre-#6704)
export PERC_QA_CELL_SUFFIX=shard-b
python docker/scripts/perc-devctl.py qa-up --skip-image-build
# QA_CONTAINER:perc-matrix-cms-h2-shard-b ; both containers coexist

docker ps --format '{{.Names}}'
# perc-matrix-cms-h2-shard-a + perc-matrix-cms-h2-shard-b, no fixed-name clobber

# Health-check each cell against its own suffix, then tear down only your own:
python docker/scripts/perc-devctl.py qa-health   # uses shard-b cell (env)
export PERC_QA_CELL_SUFFIX=shard-a
python docker/scripts/perc-devctl.py qa-health
python docker/scripts/perc-devctl.py qa-down     # removes shard-a cells only
```

Never `qa-down` without the suffix that created the cell — the default (unset) run addresses the legacy fixed name, not your suffixed cell.

#### Two-worktree concurrent freeport smoke (#2006)

Operator / agent checklist proving freeport multi-cell stacks do not collide on **published host ports**. Parent [#2001](https://github.com/intersoftdatalabs-in/percussioncms/issues/2001); freeport implementation [#2003](https://github.com/intersoftdatalabs-in/percussioncms/pull/2003) / matrix wire-up [#2014](https://github.com/intersoftdatalabs-in/percussioncms/pull/2014) (issue #2005). Sibling residual surface: [#2004](https://github.com/intersoftdatalabs-in/percussioncms/issues/2004). Companion notes also in [workbench-rest-and-qa-modes.md](../docs/developer-module/workbench-rest-and-qa-modes.md).

##### Tier 0 — allocation dry-run (no Docker, no CMS install)

Fast, CI-friendly proof of the freeport contract (preferred → freeport fallback → env override → tear-down frees):

```bash
# From repo root (Windows: py -3 or python)
python docker/scripts/freeport-concurrent-smoke.py
# optional: --quiet  (RESULT line only)
# Expected: RESULT:OK STEP:freeport-concurrent-smoke

python -m pytest docker/scripts/test_freeport_concurrent_smoke.py -q
```

What it asserts (simulates two “worktree cells” by holding ports with stdlib sockets):

|         Check          |                     Expected                      |
|------------------------|---------------------------------------------------|
| Cell A, no env pin     | Preferred baseline when free                      |
| Cell B, preferred held | Distinct freeport (not cell A)                    |
| Env override           | `QA_CMS_HOST_PORT` / `CMS_PORT` / `DTS_PORT` wins |
| Compose pair freeport  | Second CMS+DTS pair distinct from first           |
| After release          | Preferred free again (when this process held it)  |

##### Tier 1 — dry-run CLI discovery (no real containers)

Use two shells / two worktree checkouts of the same repo. Do **not** set port env vars (unless testing override).

```bash
# Worktree A (or terminal 1)
cd /path/to/worktree-a
python docker/scripts/perc-devctl.py qa-up --dry-run
# Note QA_CMS_HOST_PORT=… (often 9993 when free) and TEST_CMS_URL=…

python docker/scripts/perc-devctl.py up --dry-run
# Note CMS_PORT=… DTS_PORT=… and VERIFY_*_URL=…

# Worktree B — hold preferred first so freeport must kick in, then dry-run
# (Tier 0 script already holds preferred; or start a real cell in A first)
cd /path/to/worktree-b
# Unset any pin:
#   Unix: unset QA_CMS_HOST_PORT CMS_HOST_PORT CMS_PORT DTS_PORT
#   Windows PowerShell: Remove-Item Env:QA_CMS_HOST_PORT -ErrorAction SilentlyContinue  (etc.)
python docker/scripts/perc-devctl.py qa-up --dry-run
# Assert QA_CMS_HOST_PORT differs from worktree A when A still holds preferred
```

**Env override wins** (either worktree):

```bash
# Unix
export QA_CMS_HOST_PORT=18001
python docker/scripts/perc-devctl.py qa-up --dry-run
# Expect QA_CMS_HOST_PORT=18001 and TEST_CMS_URL=http://127.0.0.1:18001

export CMS_PORT=19111 DTS_PORT=19112
python docker/scripts/perc-devctl.py up --dry-run
# Expect CMS_PORT=19111 DTS_PORT=19112 in printed VERIFY_* URLs
```

##### Tier 2 — live stacks (optional; real Docker + probes)

Requires Docker, packaged CMS installer for QA (`modules/perc-distribution-tree` assembly jar), and free machine resources. QA cell container names are isolated per shard since #6704 (see "QA cell name suffix" below): export a distinct `PERC_QA_CELL_SUFFIX` (or pass `--cell-suffix`) per concurrent checkout and two cells can stay up side by side. Without a suffix the legacy fixed names (`perc-matrix-cms-h2`, `perc-matrix-dts-h2`) still apply — last-writer-wins `rm -f`, so concurrent runs must use suffixes. (Dev compose stacks still share the single `percussion-cms-dts` container name; Path C below is unchanged.)

**Path A — sequential QA (same host, prove freeport + probes + tear-down):**

```bash
# 1) Worktree A — no port pin
cd /path/to/worktree-a
python docker/scripts/perc-devctl.py qa-up
# Record PORT_A from QA_CMS_HOST_PORT=… ; curl/qa-health the printed TEST_CMS_URL
python docker/scripts/perc-devctl.py qa-health

# 2) Tear-down A; confirm publish freed
python docker/scripts/perc-devctl.py qa-down
# Port PORT_A should be free for bind again (Tier 0 or a short Python is_port_free check)

# 3) Worktree B — no port pin (gets preferred when free)
cd /path/to/worktree-b
python docker/scripts/perc-devctl.py qa-up
python docker/scripts/perc-devctl.py qa-health
python docker/scripts/perc-devctl.py qa-down
```

**Path B — concurrent freeport under a live holder (port collision only):**

```bash
# Terminal A — occupy preferred QA port without full install (or leave a cell up)
python -c "import socket;s=socket.socket();s.bind(('127.0.0.1',9993));s.listen(1);input('holding 9993; Enter to release')"

# Terminal B — worktree B, no pin
python docker/scripts/perc-devctl.py qa-up --dry-run
# Expect QA_CMS_HOST_PORT != 9993
# Optional full: qa-up (if no other perc-matrix-cms-h2), qa-health, qa-down
```

**Path C — dev compose `up` / `verify` (single container name `percussion-cms-dts`):**

```bash
# Worktree A
python docker/scripts/perc-devctl.py up
# Record CMS_PORT / DTS_PORT; perc-devctl.py verify when stack ready
python docker/scripts/perc-devctl.py down

# Worktree B (after A down, or with preferred held) — no pin
python docker/scripts/perc-devctl.py up --dry-run   # assert freeport when preferred taken
# Env override: CMS_PORT=19111 DTS_PORT=19112 python docker/scripts/perc-devctl.py up
python docker/scripts/perc-devctl.py down
```

**Pass criteria (summary):**

|          Step           |                             Pass when                             |
|-------------------------|-------------------------------------------------------------------|
| No pin, preferred free  | Cell uses preferred baseline                                      |
| No pin, preferred taken | Second cell uses freeport ≠ first                                 |
| Env set                 | Printed / published port equals env                               |
| Probe (live)            | `qa-health` / `verify` RESULT:OK (or HTTP 200/302 on login)       |
| Tear-down               | `qa-down` / `down`; host ports free; no orphan cell for that name |

##### Related helpers

|                   Artifact                    |                                            Role                                            |
|-----------------------------------------------|--------------------------------------------------------------------------------------------|
| `docker/scripts/perc_host_ports.py`           | `find_free_port` / `is_port_free` / `resolve_host_port`                                    |
| `docker/scripts/perc-devctl.py`               | `up` / `verify` / `qa-up` pin + print ports                                                |
| `docker/scripts/matrix-install-smoke.py`      | Matrix CMS/DTS freeport publish + probe                                                    |
| `docker/scripts/freeport-concurrent-smoke.py` | Tier 0 allocation smoke (#2006)                                                            |
| Unit tests                                    | `test_perc_devctl.py`, `test_matrix_install_smoke.py`, `test_freeport_concurrent_smoke.py` |

#### QA mode (`qa-up` / `qa-health` / `qa-down`)

Starts an ephemeral **CMS + H2** matrix cell (same stack as `matrix-install-smoke.py --product cms --db h2 --keep`), waits for docker `Health.Status=healthy` **and** the resolved host probe URL (`http://127.0.0.1:<QA_CMS_HOST_PORT>/Rhythmyx/login`) with host log scan, prints `TEST_CMS_URL` / admin username (password from generated install file when available), and tears down with `docker rm -f perc-matrix-cms-h2` so ports and disk are freed (no multi-GB named volume by default). Full operator flow: [workbench-rest-and-qa-modes.md](../docs/developer-module/workbench-rest-and-qa-modes.md) → **QA mode** section. Concurrent freeport checklist: **Two-worktree concurrent freeport smoke** above.

**Sample sites under Explorer `/Sites` (#3001 / #2989):** CMS+H2 matrix cells pass installer `--demo-sites` by default (`docker/matrix/cell-entrypoint.py` → ANT `installSampleSites`) so `GET …/path/folder/Sites` and the modern Explorer tree list Corporate/Enterprise Investments after a fresh `qa-up`. Opt out with env `DEMO_SITES=false` or cell flag `--no-demo-sites`. External-DB matrix cells stay off unless `DEMO_SITES=true`. Requires a **new** silent install (re-run `qa-up` after image/entrypoint change); an already-installed empty `RXSITES` cell is not backfilled.

**Database Explorer allow-list on QA cells (#8462):** CMS+H2 matrix cells seed `databaseExplorer.allowListedDatasources=cms=repository` into the installed `rxconfig/Server/server.properties` after silent install and before Jetty start (`docker/matrix/cell-entrypoint.py`), so the Database Explorer / Pipelines catalog-picker specs (`developer-database-explorer-*.spec.js`, `developer-pipelines-catalog-pickers.spec.js`, `developer-pipelines-datasource-backend.spec.js`) run on a fresh `qa-up` without manual in-cell surgery. QA cells only — shipped installs keep the key absent (empty catalog) unless an operator sets it, and a non-blank value already in the installed file is preserved. Requires a **new** silent install (re-run `qa-up` after image/entrypoint change); already-running cells are not backfilled.

##### Rhythmyx ApplicationContext fail-fast (#2462 / #2480 / #2423)

Jetty can report the HTTP connector **Started** while the ROOT/Rhythmyx Spring `ApplicationContext` failed (e.g. `BeanCurrentlyInCreationException` / circular `folderHelper` wiring). A port-up or HTTP-only probe is **not** sufficient. The same markers apply to **QA matrix cells** and the **cms-dts compose stack**.

| Signal | Where | Operator meaning |
|--------|--------|------------------|
| `RESULT:OK STEP:qa-health HTTP:… HEALTH:healthy …` | `perc-devctl.py qa-health` | Probe URL ready, docker `Health.Status=healthy` for the QA cell, **and** recent `docker logs` have **no** Rhythmyx context-failure markers (#2537 / #2481). Default probe URL is the matrix-recommended primary `/Rhythmyx/rest/mimetypes` (Spring-managed `MimeTypeResource.ping()` — returns 404 when the Rhythmyx Spring context is dead; #2482). Override with env `RHYTHMYX_HEALTH_PATH=…` |
| `RESULT:OK STEP:verify CMS_HTTP:… DTS_HTTP:… HEALTH:healthy` | `perc-devctl.py verify` (and `verify-fix` / `deploy-jar --verify`) | CMS+DTS HTTP ready, docker health healthy, **and** cms-dts logs have **no** Rhythmyx context-failure markers; `VERIFY_CMS_PATH` is the matrix-recommended secondary (`/Rhythmyx/rest/folders/by-path/Assets`) (#2482) |
| `RESULT:… HEALTH:healthy\|unhealthy\|starting\|none` | `qa-health` (matrix cell) and `verify` / `_verify_inline` (cms-dts) | Inspect status from `_docker_health` on every RESULT (OK and FAIL); `none` = container has no Health block; `unknown` = docker/container missing |
| `RESULT:FAIL … DETAIL:rhythmyx_context_failed MATCH:…` | `qa-health`, compose `verify` / `_verify_inline`, or matrix cell `detail` | **Fail-fast**: Spring/Jetty context death detected in logs; treat stack as unusable even if HTTP / docker health answered green |
| `RESULT:FAIL … DETAIL:server_log_errors MATCH:…` | same | **Fail-fast**: ERROR/FATAL/SEVERE in product/install logs (`server.log`, InstallPackages, install, tablefactory — same set as `perc-doctor check-logs` / #2556) |
| `RESULT:FAIL … DETAIL:timeout after Ns (last_http=… health=…)` | `qa-health` | Probe never became ready (HTTP and/or Health not green); if logs later show context fail, re-run `qa-health` or `docker logs perc-matrix-cms-h2`. Bare `qa-health` uses the **running** cell publish (`docker port perc-matrix-cms-h2`), then last `qa-up` log, not a fresh preferred `:9993` (#4597). Timeout RESULT may include `HINT:cell_publishes:<port>` when the probe port is dead but the cell is mapped elsewhere. |
| `RESULT:FAIL … DETAIL:timeout after Ns (cms_http=… dts_http=… health=…)` | `verify` | Stack never became ready; scan `docker logs percussion-cms-dts` for context markers |
| Matrix `status=fail` + `detail` containing `rhythmyx_context_failed` | `matrix-install-smoke.py` CMS cells | Same fail-fast during cell HTTP wait (container log scan) |
| Matrix `status=fail` + `detail` containing `docker_health_unhealthy` | `matrix-install-smoke.py` CMS cells / `qa-up` | **Fail-fast** when `docker inspect` already reports `Health.Status=unhealthy` — does **not** burn full `--probe-timeout` (#2535 / #2481) |
| Matrix `status=fail` + `detail` containing `docker_health_timeout` | same | Probe timed out while health was still `starting` / not `healthy` |
| Docker `Health.Status=healthy` | matrix cell / cms-dts image HEALTHCHECK (#2481) | In-container probe ready **and** local Jetty logs have **no** context-failure markers |
| Docker `Health.Status=unhealthy` | same | Context failed and/or probe not ready — **do not** attach Playwright; inspect health log + `docker logs` |
| Docker `Health.Status=starting` | same | Still inside HEALTHCHECK `start_period` (matrix cells: long install window) |
| Docker `Health.Status=none` | container without HEALTHCHECK | Inspect has no `.State.Health` block (`_docker_health` → `none`) |
| **Probe URL matrix (#2482)** | `docs/ai-generated/tasks/2482-readiness-signal/rhythmyx-readiness-probe-matrix.md` + `PROBE_URL_MATRIX` constant in `docker/scripts/rhythmyx_ready.py` | Capability matrix of existing product endpoints (login, REST `ping()`, REST `Folders`, openapi) + which ones **actually** imply the Rhythmyx Spring `ApplicationContext` is up. Default in `qa-health` already flips to the matrix-recommended primary |

##### Matrix / qa-up wait policy (CMS cells, #2535)

After the in-image HEALTHCHECK lands (#2481), **CMS** matrix cells (and therefore `perc-devctl qa-up`, which delegates to `matrix-install-smoke.py --product cms --db h2 --keep`) wait with this combined policy:

1. **Host log scan** (`rhythmyx_ready` markers) — fail-fast on context death (unchanged belt-and-braces from #2462).
2. **Docker `Health.Status`** — require `healthy`; **fail-fast** when inspect already reports `unhealthy` (do not wait full `--probe-timeout`).
3. **Host HTTP probe** — `/Rhythmyx/login` ready codes (200/302/401/403).

HTTP alone during HEALTHCHECK `start_period` (status still `starting`) is **not** enough. Rebuild the matrix image after pulling HEALTHCHECK changes so the cell has a real health block.

```bash
# CMS cell / qa-up wait DETAIL tokens (matrix JSON detail / probe failed: …):
#   docker_health_unhealthy health=unhealthy status=running …
#   docker_health_timeout health=starting status=running last=HTTP 200 …
#   rhythmyx_context_failed match='Failed startup of context' …
docker inspect -f "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}" perc-matrix-cms-h2
```

Markers (shared helper `docker/scripts/rhythmyx_ready.py`): `Failed startup of context`, `BeanCurrentlyInCreationException`, `Requested bean is currently in creation`, `Is there an unresolvable circular reference`.

**CMS product/install log gate (#2556):** host probes also `docker exec` tail `jetty/base/logs/server.log`, `rxconfig/Installer/InstallPackages.log` (or `logs/…`), `install.log`, and `tablefactory.log`. Operator CLI: `perc-doctor check-logs` on an install root.

##### Docker `Health.Status` (in-image HEALTHCHECK, #2481)

Matrix cells (`percussion-matrix-cell:local`) and the cms-dts image bake `docker/scripts/rhythmyx_healthcheck.py`, which reuses `rhythmyx_ready` markers:

| Container | Inspect | When **unhealthy** means |
|-----------|---------|---------------------------|
| `perc-matrix-cms-h2` (qa-up / matrix `--keep`) | `docker inspect -f "{{.State.Health.Status}}" perc-matrix-cms-h2` | Dead Rhythmyx context and/or `/Rhythmyx/login` not ready **inside** the cell |
| `percussion-cms-dts` (compose) | `docker inspect -f "{{.State.Health.Status}}" percussion-cms-dts` | Same for bind-mounted host install |

```bash
# After qa-up (or matrix --keep), re-check readiness with log scan + Health.Status (#2537):
python docker/scripts/perc-devctl.py qa-health
# OK example:
# RESULT:OK STEP:qa-health HTTP:200 HEALTH:healthy URL:… CONTAINER:perc-matrix-cms-h2 LOG:…
# FAIL example (do not attach Playwright):
# RESULT:FAIL STEP:qa-health DETAIL:rhythmyx_context_failed MATCH:Failed startup of context … HEALTH:unhealthy …
docker logs perc-matrix-cms-h2 2>&1 | findstr /i "Failed startup BeanCurrently circular folderHelper"
# Unix: docker logs perc-matrix-cms-h2 2>&1 | grep -E 'Failed startup|BeanCurrently|circular'

# Docker HEALTHCHECK (orchestrators / docker ps HEALTH column) — #2481:
docker inspect -f "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}" perc-matrix-cms-h2
# healthy | unhealthy | starting | none
docker inspect -f "{{json .State.Health}}" perc-matrix-cms-h2
# Last health log lines include assessor detail (e.g. rhythmyx_context_failed …)

# After compose up, verify also scans cms-dts logs (#2480) and prints HEALTH: (#2537):
python docker/scripts/perc-devctl.py verify
# OK example:
# RESULT:OK STEP:verify CMS_HTTP:200 DTS_HTTP:200 HEALTH:healthy LOG:…
# FAIL example:
# RESULT:FAIL STEP:verify DETAIL:rhythmyx_context_failed MATCH:Failed startup of context … HEALTH:… …
docker logs percussion-cms-dts 2>&1 | findstr /i "Failed startup BeanCurrently circular folderHelper"
# Unix: docker logs percussion-cms-dts 2>&1 | grep -E 'Failed startup|BeanCurrently|circular'
docker inspect -f "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}" percussion-cms-dts
```

**Rebuild note:** matrix image build context is `docker/` (not `docker/matrix/` alone) so HEALTHCHECK scripts are copied in. After pulling this change, rebuild with `matrix-install-smoke.py` (default) or `docker build -t percussion-matrix-cell:local -f docker/matrix/Dockerfile docker/`. Compose cms-dts: `docker compose build cms-dts`.

Unit tests: `python -m pytest docker/scripts/test_rhythmyx_ready.py docker/scripts/test_rhythmyx_healthcheck.py docker/scripts/test_healthcheck_unhealthy_inject_proof.py docker/scripts/test_perc_devctl.py docker/scripts/test_matrix_install_smoke.py -q`.

##### HEALTHCHECK unhealthy inject proof (#2536 residual of #2481)

Agent-safe harness that proves the assessor (and optionally a keep cell) reports **unhealthy** when a known Rhythmyx context-failure marker is present in the Jetty log path the in-image HEALTHCHECK tails.

| Mode | Needs Docker / full install? | What it proves |
|------|------------------------------|----------------|
| **mock** (default) | No — temp fixture tree + HTTP override | Healthy path (clean logs + HTTP 200) → exit 0; inject `Failed startup of context` into `jetty/base/logs/jetty.log` → exit 1 + `rhythmyx_context_failed`; recovery after clean rewrite → exit 0 |
| **live** | Yes — running keep cell (`perc-matrix-cms-h2` or `--container`) | `docker exec` appends marker into container Jetty log; re-runs baked `rhythmyx_healthcheck.py`; optional `--require-inspect-unhealthy` for `docker inspect` Health.Status |

```bash
# CI / overnight (no Docker, no CMS install):
python docker/scripts/healthcheck_unhealthy_inject_proof.py
# RESULT:OK STEP:healthcheck-unhealthy-inject-proof MODE:mock DETAIL:healthy+inject_unhealthy_ok

# Quiet (RESULT line only):
python docker/scripts/healthcheck_unhealthy_inject_proof.py --quiet

# After qa-up / matrix --keep (optional live inject):
python docker/scripts/perc-devctl.py qa-up
python docker/scripts/healthcheck_unhealthy_inject_proof.py --mode live
# RESULT:OK STEP:healthcheck-unhealthy-inject-proof MODE:live …
# Optional: also wait for Docker HEALTHCHECK interval to flip inspect:
python docker/scripts/healthcheck_unhealthy_inject_proof.py --mode live --require-inspect-unhealthy
docker inspect -f "{{.State.Health.Status}}" perc-matrix-cms-h2
# unhealthy
```

Cross-platform: host paths use `pathlib.Path` (Windows/macOS/Linux); container paths always use `/`. Unit tests: `docker/scripts/test_healthcheck_unhealthy_inject_proof.py`.

### `docker/scripts/freeport-concurrent-smoke.py`

Allocation-only smoke for multi-worktree freeport (#2006). No Docker and no CMS install — holds preferred ports with stdlib sockets, asserts second-cell freeport and env override, prints `RESULT:OK|FAIL STEP:freeport-concurrent-smoke`. See **Two-worktree concurrent freeport smoke** above. Unit tests: `test_freeport_concurrent_smoke.py`.

### `docker/scripts/hot-deploy-jar.py`

Cross-platform replacement for the legacy `hot-deploy-jar.sh`. Copies a built module jar into a running cms-dts container:

```
python3 docker/scripts/hot-deploy-jar.py --jar modules/utils/target/utils-8.2.0.jar --target both --restart
```

Default container: `percussion-cms-dts`. Default target: `both` (CMS + DTS lib dirs). `--target` accepts `cms`, `dts`, `both`, or an absolute container path.

**H2 QA cell (`perc-matrix-cms-h2`):** this default is **not** the Rhythmyx WAR classpath. Product SNAPSHOTs (`perc-system`, `sitemanage`, …) load from `/opt/Percussion/jetty/base/webapps/Rhythmyx/WEB-INF/lib/`. After `docker cp` into that dir, restart Jetty **inside** the cell and run `perc-devctl.py qa-health`. Do not `docker restart` the cell (silent install wipes copies). `qa-up --skip-image-build` does not refresh `perc-system`; if you copy a newer `sitemanage`, copy a matching `perc-system` too or ROOT fails at startup (`NoClassDefFoundError`). Cycle Verify #4174: a skip-image-build cell plus SPA-only `--then-qa-deploy-webui` left `option[value=sitemap-xml]` in the UI while PUT `/virtual` 400'd because the in-cell `perc-system` predated the sitemap-xml allow-list. Use `qa-deploy-war-jars` (implied by `qa-up --skip-image-build --then-qa-deploy-webui`) to copy `perc-system` / `rest` / `sitemanage` / `extensions-workflow` / `utils` SNAPSHOTs **and** `commons-email2-core` / `commons-email2-jakarta` / `jakarta.mail` 2.x into `WEB-INF/lib`. Cycle Verify #4456: SNAPSHOT-only copy left `perc-system` referencing `org.apache.commons.mail2` while the cell WAR still lacked mail2 (then `jakarta.mail.Authenticator`, then a stale `extensions-workflow` still compiled against `org.apache.commons.mail.EmailException`), so Jetty logged `Failed startup of context`. Cycle Verify #5323: the installer `utils` jar still calls `Safelist.addTags("noscript")` (jsoup 1.23 rejects it), so checkout of a page whose body contains `<noscript>` fails until `qa-deploy-war-jars` copies a `utils` SNAPSHOT that renames the tag to `perc-noscript` before clean. #4599: a module with no `target/` jar (a fresh checkout, or a module never built in this worktree) is resolved from the **local Maven repository** instead, so `qa-deploy-war-jars` no longer needs every module built twice. Only the project version (for example `8.2.0-SNAPSHOT`) is accepted, so a stale release in the local repository is never deployed. When neither the module `target/` nor the local repository has the jar, the deploy step stops with the module path and the `mvnw clean install` command to run.

### `docker/scripts/hot-deploy-webui-modern.py`

Hot-copy the **full** built WebUI modern SPA into the H2 QA WAR (`#3893` / `#3948` / `#4141`). Cycle Verify failed when only hashed files under `cm/modern/assets/` were copied, and again when only `rest`/`sitemanage` SNAPSHOTs were jar-copied into a `--skip-image-build` cell: `spa.jsp` still loaded a stale `perc-modern-ui.js` that imported an older `developer-<hash>.js` (csv/sql/http-json present, later kinds such as `option[value=object-storage]`, `rss-atom`, `icalendar`, or `sitemap-xml` count 0).

```
python docker/scripts/perc-devctl.py qa-deploy-webui
# equivalent:
python docker/scripts/hot-deploy-webui-modern.py
# after qa-rebuild-chain when a cell is already running:
python docker/scripts/perc-devctl.py qa-rebuild-chain --skip-tests --then-qa-deploy-webui
# qa-up on a skip-image-build cell that must pick up the current SPA
# and sitemap-xml allow-list SNAPSHOTs (#4174):
python docker/scripts/perc-devctl.py qa-up --skip-image-build --then-qa-deploy-webui
# equivalent jar copy after the cell is already up:
python docker/scripts/perc-devctl.py qa-deploy-war-jars --restart-jetty
```

Default source: `WebUI/target/generated-webui/cm/modern` (entry `assets/perc-modern-ui.js`, `assets/perc-modern-ui.css`, hashed chunks, optional `index.html`). Default container: `perc-matrix-cms-h2`. Dest: `/opt/Percussion/jetty/base/webapps/Rhythmyx/cm/modern/`. The script refuses a bundle unless `perc-modern-ui.js` or the `developer-*.js` chunk it imports contains the quoted wire values `object-storage`, `rss-atom`, `icalendar`, **and** `sitemap-xml` **and** `developer-am-new` (single/double quotes or template-literal backticks from Vite 8 minification — not a bare substring; TS identifiers are minified away). It does **not** `docker restart` the cell — restart Jetty inside the cell, then `qa-health`. Unit tests: `docker/scripts/test_hot_deploy_webui_modern.py`.

### `docker/scripts/hot-deploy-rhythmyx-war-jars.py`

Hot-copy `perc-system`, `rest`, `sitemanage`, `extensions-workflow`, and `utils` SNAPSHOTs plus `commons-email2-core` / `commons-email2-jakarta` / `com.sun.mail:jakarta.mail` 2.x into the H2 QA WAR `WEB-INF/lib` (`#4174` / `#4456` / `#5323`). Refuses `perc-system` that lacks `PSSitemapXmlVirtualSiteSource`. Refuses a `utils` jar whose `PSHtmlUtils` lacks the `perc-noscript` shield (falls back to `~/.m2/repository/com/percussion/utils` when `modules/utils/target` is stale or missing). Removes only `utils-*-SNAPSHOT.jar` copies of that artifact — not AWS SDK `utils-2.50.2.jar` / `utils-lite-*.jar` (`software.amazon.awssdk:utils`), which share the filename prefix and are required for `sys_amazons3`. Refuses deploy when those jars are missing from `system/target`, the WebUI WAR lib, or `~/.m2/repository`. Removes stale `commons-email-*.jar` (1.x) and `jakarta.mail-1.x` (not `jakarta.mail-api`) so they cannot shadow mail2. Does **not** `docker restart` the cell. `--restart-jetty` runs in-cell `StopJetty.sh`, truncates `jetty/base/logs/server.log` (so `qa-health` cannot match a prior `Failed startup of context`), then detached `StartJetty.sh`. Unit tests: `docker/scripts/test_hot_deploy_rhythmyx_war_jars.py`.

## Container entrypoint

### `docker/entrypoint/install-update.py`

Cross-platform replacement for `install-update.sh`. Runs inside the cms-dts container at startup. **Service-only mode**: the install lives entirely on the host (see `scripts/install-cms-dev.py`); this script only starts the service.

Container-side invocation (set in `docker/cms/Dockerfile`):

```dockerfile
ENTRYPOINT ["/usr/local/bin/python3", "/usr/local/bin/install-update.py"]
```

`--service-mode` defaults to `cms-dts` (start both). Other values: `cms`, `dts`.

## Matrix install smoke (Layer 1 — CMS + DTS)

Ephemeral cells mount the real installer jars (not a fictional `perc-preinstall.jar`):

| Product |            Installer jar (customer-shipped assembly only)            |        Start after install        |        Preferred host probe (when free / no env)        |
|---------|----------------------------------------------------------------------|-----------------------------------|---------------------------------------------------------|
| CMS     | `modules/perc-distribution-tree/target/perc-distribution-tree.jar`   | `jetty/StartJetty.sh`             | `http://127.0.0.1:<CMS_HOST_PORT\|9993>/Rhythmyx/login` |
| DTS     | `…/delivery-tier-distribution/target/delivery-tier-distribution.jar` | `TomcatStartup.sh` / `startup.sh` | `http://127.0.0.1:<DTS_HOST_PORT\|9983>/`               |

Do **not** use `*-SNAPSHOT.jar` — those are plain module jars without the runnable installer main class. Package with `mvn package` so the assembly `finalName` jars exist and are non-empty.

```bash
# Prereq: package installers (CMS required; DTS if --product includes dts)
cd modules/perc-distribution-tree && ../../mvnw package -DskipTests
cd deliverytiersuite/delivery-tier-suite/delivery-tier-distribution && ../../../../mvnw package -DskipTests

# CMS + H2 (no external DB container)
# Strict rebuild-chain preflight runs first (#2531 / #2486); STALE → exit 2
python3 docker/scripts/matrix-install-smoke.py --product cms --db h2

# CMS + PostgreSQL (starts compose profile postgres)
python3 docker/scripts/matrix-install-smoke.py --product cms --db postgresql

# Both products × H2 and PostgreSQL (CMS preflight still runs once before cells)
python3 docker/scripts/matrix-install-smoke.py --product cms,dts --db h2,postgresql

# DTS only × Layer-1 DB matrix without Oracle (H2 + common external profiles)
# DTS-only skips WebUI WAR preflight
python3 docker/scripts/matrix-install-smoke.py --product dts --db h2,postgresql,mysql,sqlserver

# CMS + Oracle XE (opt-in; heavy image — see Oracle section below)
# Requires ORACLE_PASSWORD + ORACLE_APP_PASSWORD in .env.compose
python3 docker/scripts/matrix-install-smoke.py --product cms --db oracle

# Leave cell up for Playwright Layer 2 (perc-qa-automation)
python3 docker/scripts/matrix-install-smoke.py --product cms --db postgresql --keep
# Prefer printed/pinned CMS_HOST_PORT (or set CMS_HOST_PORT before matrix).
# Example when preferred 9993 was free:
TEST_CMS_URL=http://127.0.0.1:${CMS_HOST_PORT:-9993} TEST_DB_TYPE=postgresql \
  npm test --prefix modules/perc-qa-automation/frontend -- tests/install.spec.js

# Destroy cells but keep external DBs for a follow-up matrix run
python3 docker/scripts/matrix-install-smoke.py --product cms --db postgresql --keep-db

# Force-stop every external DB used by this matrix (including pre-existing)
python3 docker/scripts/matrix-install-smoke.py --product cms --db postgresql,mysql --stop-db

# Dry-run (no docker) — preflight still runs (filesystem-only) unless skipped
python3 docker/scripts/matrix-install-smoke.py --product cms --db h2 --dry-run --skip-image-build
# Dry-run Oracle cell metadata (still needs passwords in env / .env.compose)
python3 docker/scripts/matrix-install-smoke.py --product cms --db oracle --dry-run --skip-image-build

# Opt out of strict CMS preflight only when debugging a known-stale tree
# (not recommended for CI). See Rebuild-chain preflight above.
python3 docker/scripts/matrix-install-smoke.py --product cms --db h2 --skip-preflight
```

### Oracle compose profile (#1508 / live residual #2083)

Opt-in Oracle XE for matrix Layer-1 only (not started by default `perc-devctl.py up`).

|              Item              |                                                                                                    Value                                                                                                     |
|--------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Image**                      | `gvenzl/oracle-xe:21-slim` (community packaging of Oracle Database XE). Accept Oracle Free Use Terms when pulling; operators may pin a company-approved mirror by changing `image:` in `docker-compose.yml`. |
| **Image pin (observed)**       | Digest `sha256:ecdf4302ac3d134e1bac5ef6e0c223c2d0f4d4d2b6d551aa79b2346f1ab8f792` (~2.6 GiB compressed layers on pull). Tag may move; pin by digest for locked operator envs. |
| **Compose profiles**           | `oracle`, and `db-all` (starts all external matrix DBs)                                                                                                                                                      |
| **Container name**             | `percussion-oracle`                                                                                                                                                                                          |
| **Network alias**              | `oracle` on `perc-matrix-net` (cells use `DB_HOST=oracle`)                                                                                                                                                   |
| **Container port**             | `1521` (fixed)                                                                                                                                                                                               |
| **Host publish**               | `${ORACLE_PORT:-1521}:1521` (freeport / env when 1521 is taken)                                                                                                                                              |
| **Service name (`--db.name`)** | `XEPDB1` (default pluggable DB service name; override with `ORACLE_SERVICE`). **Not** a SID — structured install uses Easy Connect `@//host:port/XEPDB1`.                                                    |
| **CMS user / schema**          | `APP_USER` / `ORACLE_APP_USER` (default `percuser`); password `ORACLE_APP_PASSWORD`                                                                                                                          |
| **SYS bootstrap**              | `ORACLE_PASSWORD` (required by the image; **not** the CMS connect password)                                                                                                                                  |
| **SSL**                        | Off for compose cells (`--db.ssl.enabled=false`), same as postgres/mysql/sqlserver                                                                                                                           |
| **Resources**                  | Image ~2.6 GiB; container often ≥2 GiB RAM once open; first volume init can take minutes. Docker Desktop should leave headroom for the CMS matrix cell (recommend ≥8 GiB Docker memory for this cell alone). |
| **Start / wait**               | Compose healthcheck `start_period` 120s, retries 20×30s. Harness waits up to **600s** for `healthy` before `docker run` cell; cell `WAIT_DB_SECONDS=600`. Use `--probe-timeout 1800` for login probe.        |
| **Image notice**               | Container logs may say `gvenzl/oracle-xe` is legacy and suggest `gvenzl/oracle-free`; matrix still pins `oracle-xe:21-slim` until an intentional image migration.                                           |

```bash
# Start Oracle only (after .env.compose has ORACLE_* set)
docker compose --env-file .env.compose --profile oracle up -d oracle

# Matrix harness (starts profile, waits healthy, network-connects alias, install cell)
python3 docker/scripts/matrix-install-smoke.py --product cms --db oracle --probe-timeout 1800
```

**Live smoke (#2083):** unattended `RESULT:OK` requires the installer Easy Connect service form for `XEPDB1` (SID form `@host:port:XEPDB1` yields ORA-12505). Classic pure-SID operators can still set `DB_SERVER=@host:port:SID` via `-Ddbprops`.

### External DB teardown policy (#1516)

Matrix cells (`perc-matrix-*`) are destroyed after each cell unless `--keep`.
External compose DBs (`percussion-postgres` / `percussion-mysql` / `percussion-sqlserver` / `percussion-oracle`) follow a separate ownership rule:

|    Flag     |            Cells            |                              External DBs                               |
|-------------|-----------------------------|-------------------------------------------------------------------------|
| **Default** | Destroyed                   | Stop services **this process started** (`compose stop`; no volume wipe) |
| `--keep`    | Left running                | Left running (Layer 2 / debugging)                                      |
| `--keep-db` | Destroyed (unless `--keep`) | Left running (reuse across runs)                                        |
| `--stop-db` | Destroyed (unless `--keep`) | Stop **all** external DBs used by the matrix, even if pre-existing      |

If a DB container was already running before the harness (e.g. long-lived dev stack), the default path **reuses** it and **does not** stop it at the end. Use `--stop-db` only when you intentionally want those containers stopped. Never uses `compose down -v` by default (named volumes / operator data are preserved).

### EC2 IMDS / S3 publish from containers (issue #2284)

When CMS runs **on EC2** (including this compose stack on an EC2 host) and uses Amazon S3 publish with **instance profile** credentials:

* Prefer **IMDSv2** (`HttpTokens=required` on Amazon Linux 2023+). CMS probes IMDS with a session token; IMDSv1-only is no longer required for EC2 detection.
* If CMS is **containerized**, set the instance metadata option **`HttpPutResponseHopLimit` ≥ 2** so the IMDSv2 token PUT can leave the container network namespace. Hop limit `1` is a common cause of “not on EC2” false negatives and forced Access Key / Secret fields.
* See system site doc `s3-publish-ec2-imds.md` for the full operator checklist.

### DTS packaging notes (HTTP 9980)

DTS Tomcat listens on **`${http.port}`** from `conf/perc/perc-catalina.properties` (default **9980**), not stock Tomcat 8080. The shipping tree requires:

|                 File                  |                                              Requirement                                              |
|---------------------------------------|-------------------------------------------------------------------------------------------------------|
| `conf/server.xml`                     | Property-driven connectors (`port="${http.port}"`) + `PSSimpleRedirectorValve`                        |
| `conf/catalina.properties`            | `common.loader` includes `common/lib`; `PROPERTY_SOURCE=com.percussion.tomcat.PSTomcatPropertySource` |
| `common/lib/perc-tomcat-common-*.jar` | Must contain `com.percussion.tomcat.valves.PSSimpleRedirectorValve` (correct package)                 |

Matrix host probe: `http://127.0.0.1:9983/` → container **9980**.

Each run writes `docker/logs/matrix-results-<ts>.json` and a `RESULT:OK|FAIL STEP:matrix LOG:…` line.

Unit tests (no docker):

```bash
python3 -m pytest docker/scripts/test_matrix_install_smoke.py -v
```

## Tests (spec 994 script suite)

```sh
# Linux / macOS
bash scripts/run-python-tests.sh --skip-install --pytest-args "-q"
# Windows
scripts\run-python-tests.cmd --skip-install --pytest-args "-q"
```

The pytest collection covers all in-scope script dirs per spec 994; the docker scripts above are included automatically.

## When to add a new script here

Per root `AGENTS.md`, scripts that CI or an operator runs must be cross-platform. For docker tooling, that means: implement the logic in Python, invoke `docker` / `docker compose` via `subprocess.run([...], shell=False, ...)` (FR-008), use `pathlib.Path` (FR-007), and add a pytest module under the same directory. Avoid introducing new `.sh` files — every shell script in this directory is a candidate for spec 994 migration.
