# Percussion CMS Linux service (systemd)

## Overview

On modern Linux hosts, `install-jetty-service.sh` installs a **native systemd unit**
for the CMS Jetty process (default name `PercussionCMS`). Linux services are
**systemd-only** (GH-1976 REPLACE decision — see **Deprecation status** below):
the classic `--initd` SysV registration path is removed, and a legacy
init.d-only install is migrated to the native unit on install.

The generated `/etc/init.d/<ServiceName>` file remains on the systemd path only
as the `ExecStart` / `ExecStop` **start helper** (it is not SysV-registered by
the installer). Because that helper exists, `systemctl enable <ServiceName>` on
Debian/Ubuntu invokes `systemd-sysv-install enable <ServiceName>` and creates
classic SysV rc boot links alongside the native enablement link — see **SysV rc
link sync on Debian/Ubuntu** below. Packaging regression tests under
`com.percussion.jetty.service.ServiceSystemdOnlyPackagingTest` guard this surface.

This addresses [GitHub issue #962](https://github.com/intersoftdatalabs-in/percussioncms/issues/962)
(parent of slice [#1977](https://github.com/intersoftdatalabs-in/percussioncms/issues/1977)):
short start timeouts and empty journals when systemd wraps LSB init scripts during
long post-upgrade startups.

## Deprecation status (GH-962 slice 4 / #1976)

**init.d is replaced by systemd in this release** (written ops decision recorded
on [#1976](https://github.com/intersoftdatalabs-in/percussioncms/issues/1976),
option A — REPLACE; supersedes the earlier deferred/dual-ship records).

- **Prerequisites — met:** signed-off live Linux dual-ship soak (GH-1989 closed,
  soak PR #8225 merged) **and** the written ops decision on #1976.
- **Removed:** `install-jetty-service.sh --initd` and SysV boot registration
  (`chkconfig`/`update-rc.d`) as an install path. `--initd` is now rejected with
  a clear removed-message instead of silently changing behavior.
- **Retained only as ExecStart helper:** the generated `/etc/init.d/<ServiceName>`
  start helper is still installed on the systemd path as the
  `ExecStart`/`ExecStop` target (no SysV registration by the installer).
- **Upgrade path:** reinstall is required. The installer **migrates** a legacy
  init.d-only install for the same service name on install: it stops the legacy
  service, removes its SysV registration and files, then installs the native
  unit (see **Migration from init.d-only installs** below). A pre-existing
  systemd unit keeps the uninstall-first refusal.
- **Non-systemd hosts:** no longer supported (no init.d-only carve-out); every
  current major Linux OS uses systemd by default. Install fails closed when
  systemd is absent.

## Install flags

|    Flag     |                                        Behavior                                         |
|-------------|-----------------------------------------------------------------------------------------|
| (default)   | Install the native systemd unit (required; fails closed when systemd is absent)         |
| `--systemd` | **Require** systemd; fail install if not available (same as default)                      |
| `--initd`   | **Removed (GH-1976)** — rejected with a removed-message; systemd-only install             |

## Install (systemd — default when available)

```bash
# Must run as root (or via sudo). There is no --dry-run flag.
sudo ./install-jetty-service.sh [ServiceName] install
# optional flags:
#   --systemd   require systemd (fail if missing; this is the default behavior)
```

Prompts for the run-as user (same as before), writes:

|   Artifact   |                                                                 Path                                                                  |
|--------------|---------------------------------------------------------------------------------------------------------------------------------------|
| Environment  | `/etc/default/<ServiceName>`                                                                                                          |
| Start helper | `/etc/init.d/<ServiceName>` (from `jetty/defaults/bin/rxjetty.sh`; used by ExecStart; installer does not call chkconfig/update-rc.d on systemd hosts, but Debian/Ubuntu `systemctl enable` syncs SysV rc links via `systemd-sysv-install`) |
| Unit         | `/etc/systemd/system/<ServiceName>.service`                                                                                           |

The start-helper template ships at `<rxDir>/jetty/defaults/bin/rxjetty.sh` (GH-1983). Install
substitutes `${rxjetty_service}` into `/etc/init.d/<ServiceName>` on the systemd path
(helper only — no SysV registration). Service install hard-fails if that template is missing.

Then:

```bash
sudo systemctl daemon-reload
sudo systemctl enable <ServiceName>
sudo systemctl start <ServiceName>
sudo systemctl status <ServiceName>
journalctl -u <ServiceName> -n 100 --no-pager
```

### SysV rc link sync on Debian/Ubuntu (systemd-sysv-install)

The systemd path keeps `/etc/init.d/<ServiceName>` as the `ExecStart`/`ExecStop`
helper (see the table above) and the installer itself does not call
`chkconfig` or `update-rc.d`. On Debian/Ubuntu, however, `systemctl enable
<ServiceName>` detects that `/etc/init.d/<ServiceName>` exists and invokes
`/lib/systemd/systemd-sysv-install enable <ServiceName>` (systemd prints
"Synchronizing state of <ServiceName>.service with SysV service script"). That
helper creates classic SysV rc boot links such as `/etc/rc2.d/S01PercussionCMS`
and `/etc/rc5.d/S01PercussionCMS` (for the default service name) alongside
`/etc/systemd/system/multi-user.target.wants/<ServiceName>.service`.

At boot the native systemd unit wins; no double-start occurs. `uninstall`
removes the native unit, its enablement link, the init.d helper, and the SysV
rc links for that service name.

### Privilege model

- The **unit does not set `User=`**; systemd starts the unit as root.
- The Jetty init helper drops / applies the process user from `JETTY_USER` in
  `/etc/default/<ServiceName>` (set from the install-time run-as prompt).
- This matches the historic init.d-only path.

## Root requirement and non-root / dry-run limitations

`install-jetty-service.sh` **requires root** (`id -u` must be `0`). It writes under
`/etc/systemd/system`, `/etc/init.d`, `/etc/default`, and run directories, then runs
`systemctl daemon-reload` / `enable`.

|               What you need               |                                  Non-root / dry-run                                  |
|-------------------------------------------|--------------------------------------------------------------------------------------|
| Live install, enable, start, uninstall    | **Not supported** without root                                                       |
| Inspect unit template keys before install | **Yes** — read `percussion-cms.service.in` next to this README                       |
| Verify flags and selection logic          | **Yes** — read `install-jetty-service.sh` (no host writes)                           |
| Structural contract tests (CI / dev)      | **Yes** — Maven tests; no root, no live systemd                                      |
| Preview generated unit without installing | **Manual** — copy template, substitute placeholders offline (no product `--dry-run`) |

There is **no** `--dry-run` installer flag. Offline review of the template + scripts is
the supported dry-run path (see checklist below).

CI also runs a **user-namespace soak** (`scripts/linux-service-namespace-soak.sh`) that
executes this installer against private `/etc`, `/run`, and `/var` mounts and a fake
`systemctl`. That proves systemd install / uninstall / legacy init.d-only→systemd
migration on install / `--initd` rejection and that the rendered unit keeps
`TimeoutStartSec=1800`. The QA automation systemd container soak
(`perc-devctl qa-service-lifecycle --product cms` in the source tree) additionally
drives real in-container `systemctl enable/start/stop/restart/status` + `journalctl`,
checks the shipped `jetty/service/` layout, verifies `TimeoutStartUSec`, a controlled
slow start, the Debian/Ubuntu `systemctl enable` SysV rc link sync, `--initd`
rejection, and seeded legacy init.d-only → systemd migration on install. Bare-metal
SELinux/AppArmor policy validation remains release validation.

## Dry-run install checklist (no live root)

Use this on a packaging machine, CI agent, or non-root workstation:

1. **Confirm artifacts ship**:
   - under `<rxDir>/jetty/service/`: `percussion-cms.service.in`, `install-jetty-service.sh`,
     this `README-systemd.md`
   - under `<rxDir>/jetty/defaults/bin/`: `rxjetty.sh` (start-helper template; required by install)
2. **Contract keys** in the unit template (see
   `specs/988-linux-systemd-services/contracts/systemd-unit-contract.md`):
   - `Type=forking`, `PIDFile=`, `EnvironmentFile=`, `ExecStart`/`ExecStop`
   - `TimeoutStartSec` ≥ 900 (default **1800**), `StandardOutput`/`StandardError=journal`
   - `WantedBy=multi-user.target`, `After=network.target`
   - Privilege model documented (no bare `User=` without docs)
3. **Flags**: script documents `--systemd`; `--initd` must be rejected as removed (GH-1976).
4. **Systemd-only**: systemd path keeps `/etc/init.d/<name>` only as ExecStart helper and
   the installer skips chkconfig/update-rc.d; on Debian/Ubuntu `systemctl enable` still
   syncs SysV rc links via `systemd-sysv-install` (see above); a legacy init.d-only
   install (helper present, no unit) is migrated on install.
5. **Run structural tests** (no root):

   ```bash
   # from repo, module standalone
   cd modules/perc-jetty
   ../../mvnw test -Dtest=SystemdUnitTemplateTest,InstallJettyServiceScriptTest,RxJettyStartHelperTemplateTest
   ```
6. **Migration rehearsal (document only)**: uninstall → install order below; do not
   run against production without change control.

## Long startup / upgrades

The unit sets `TimeoutStartSec=1800` (30 minutes) so package/DB upgrade work during
start does not false-fail under systemd. To raise further, use a drop-in:

```bash
sudo systemctl edit PercussionCMS
# [Service]
# TimeoutStartSec=3600
```

Application logs remain under `JETTY_BASE/logs/` (see Log4j2 `server.log`).

## Uninstall

```bash
sudo ./install-jetty-service.sh [ServiceName] uninstall
```

Disables and removes the systemd unit (when present), removes the init.d helper and
default files, clears SysV rc links for that service name (including links synced by
`systemd-sysv-install` on Debian/Ubuntu), and clears the run directory.

## Migration from init.d-only installs

Reinstall is required, and the installer **migrates** a legacy init.d-only install
for the same service name automatically on install (GH-1976) — provided the legacy
install belongs to this install tree (same `JETTY_BASE` in `/etc/default/<name>`; a
same-named service from a different tree keeps the uninstall-first refusal). If the
legacy default file is missing or records no base, migration proceeds on the helper
marker alone and logs the base as `unknown`:

1. `sudo ./install-jetty-service.sh PercussionCMS install` — detects the legacy
   helper with no systemd unit, stops the legacy service if running, removes its
   SysV registration and files, then installs and enables the native unit
2. `sudo systemctl start PercussionCMS`
3. `sudo systemctl status PercussionCMS` and `journalctl -u PercussionCMS -n 50 --no-pager`

A manual uninstall → install (below) remains valid, and is still required when a
systemd unit already exists (the installer refuses to layer registrations):

1. `sudo ./install-jetty-service.sh PercussionCMS uninstall` (stops service if running)
2. `sudo ./install-jetty-service.sh PercussionCMS install`
3. `sudo systemctl start PercussionCMS`

## `--initd` removed (GH-1976)

```bash
sudo ./install-jetty-service.sh PercussionCMS install --initd   # rejected: systemd-only
```

Classic SysV/init.d registration is no longer offered. Linux services are
systemd-only; hosts without systemd are unsupported. The generated
`/etc/init.d/<ServiceName>` file remains only as the native unit's
`ExecStart`/`ExecStop` start helper.
