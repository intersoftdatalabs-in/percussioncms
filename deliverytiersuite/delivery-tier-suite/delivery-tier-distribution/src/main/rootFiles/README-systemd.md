# Percussion DTS Linux services (systemd)

Production and Staging DTS installers install a **native systemd unit**
(same approach as CMS Jetty / GH-962; docs parity for slice
[#1977](https://github.com/intersoftdatalabs-in/percussioncms/issues/1977)). Linux
services are **systemd-only** (GH-1976 REPLACE decision — see **Deprecation
status** below).

|         Installer         |   Default service name    |
|---------------------------|---------------------------|
| `DTSProductionService.sh` | `PercussionProductionDTS` |
| `DTSStagingService.sh`    | `PercussionStagingDTS`    |

### Systemd-only policy (GH-1976)

The classic `--initd` SysV registration path is removed, and a legacy
init.d-only install is migrated to the native unit on install. Packaging guards:
`DtsLinuxServiceSystemdOnlyPackagingTest`.

Shared unit template: `dts-tomcat.service.in` (must sit next to the role
installer under `Deployment/Server/` after install/upgrade — `installDts.xml`
co-locates it with `DTS*Service.sh`; GH-1984). Ops README also remains at the
DTS install root and is co-located under `Deployment/Server/` on Linux.

The generated `/etc/init.d/<ServiceName>` file remains on the systemd path only
as the **start helper** — `ExecStart` / `ExecStop` invoke it. The installer does
**not** call chkconfig / update-rc.d on the systemd path, but because that helper
exists, `systemctl enable <ServiceName>` on Debian/Ubuntu invokes
`systemd-sysv-install enable <ServiceName>` and creates classic SysV rc boot
links alongside the native enablement link — see **SysV rc link sync on
Debian/Ubuntu** below. Windows `.bat` installers are unchanged (Tomcat Windows
service).

## Deprecation status (GH-962 slice 4 / #1976)

**init.d is replaced by systemd in this release** (written ops decision recorded
on [#1976](https://github.com/intersoftdatalabs-in/percussioncms/issues/1976),
option A — REPLACE; supersedes the earlier deferred/dual-ship records).

- **Prerequisites — met:** signed-off live Linux dual-ship soak (GH-1989 closed,
  soak PR #8225 merged) **and** the written ops decision on #1976.
- **Removed:** `DTS*Service.sh --initd` and SysV boot registration
  (`chkconfig`/`update-rc.d`) as an install path. `--initd` is now rejected with
  a clear removed-message instead of silently changing behavior.
- **Retained only as ExecStart helper:** the generated `/etc/init.d/<ServiceName>`
  start helper is still installed on the systemd path as the
  `ExecStart`/`ExecStop` target (no SysV registration by the installer).
- **Upgrade path:** reinstall is required. The installer **migrates** a legacy
  init.d-only install for the same service name on install: it stops the legacy
  service, removes its SysV registration and files, then installs the native
  unit (see **Migration from init.d-only** below). A pre-existing systemd unit
  keeps the uninstall-first refusal.
- **Non-systemd hosts:** no longer supported (no init.d-only carve-out); install
  fails closed when systemd is absent.

## Install flags

|    Flag     |                                       Behavior                                       |
|-------------|--------------------------------------------------------------------------------------|
| (default)   | Install the native systemd unit (required; fails closed when systemd is absent)      |
| `--systemd` | **Require** systemd; fail install if not available (same as default)                   |
| `--initd`   | **Removed (GH-1976)** — rejected with a removed-message; systemd-only install         |

## Install

```bash
# Must run as root (or via sudo). There is no --dry-run flag.
# From Deployment/Server/ (where installDts places the role script + unit template)
cd /path/to/DTS/Deployment/Server
sudo ./DTSProductionService.sh [ServiceName] install
sudo ./DTSStagingService.sh [ServiceName] install

# Flags (optional):
#   --systemd   require systemd (fail if missing; this is the default behavior)
```

On systemd hosts the installer writes:

|   Artifact   |                                              Path                                               |
|--------------|-------------------------------------------------------------------------------------------------|
| Environment  | `/etc/default/<ServiceName>`                                                                    |
| Start helper | `/etc/init.d/<ServiceName>` (used by ExecStart; installer does not call chkconfig/update-rc.d on systemd hosts, but Debian/Ubuntu `systemctl enable` syncs SysV rc links via `systemd-sysv-install`) |
| Unit         | `/etc/systemd/system/<ServiceName>.service`                                                     |

Then:

```bash
sudo systemctl start PercussionProductionDTS
sudo systemctl status PercussionProductionDTS
journalctl -u PercussionProductionDTS -n 100 --no-pager
```

### SysV rc link sync on Debian/Ubuntu (systemd-sysv-install)

The systemd path keeps `/etc/init.d/<ServiceName>` as the `ExecStart`/`ExecStop`
helper and the installer itself does not call `chkconfig` or `update-rc.d`. The
install script runs `systemctl enable <ServiceName>.service`; on Debian/Ubuntu
systemd detects that `/etc/init.d/<ServiceName>` exists and invokes
`/lib/systemd/systemd-sysv-install enable <ServiceName>` (systemd prints
"Synchronizing state of <ServiceName>.service with SysV service script"). That
helper creates classic SysV rc boot links such as
`/etc/rc2.d/S01PercussionProductionDTS` and
`/etc/rc5.d/S01PercussionProductionDTS` (for the default Production service
name) alongside
`/etc/systemd/system/multi-user.target.wants/<ServiceName>.service`.

At boot the native systemd unit wins; no double-start occurs. `uninstall`
removes the native unit, its enablement link, the init.d helper, and the SysV
rc links for that service name.

`TimeoutStartSec=1800` (30 minutes). Override with `systemctl edit <name>`.

Application logs: `$CATALINA_BASE/logs/` (and Log4j2 configs under `conf/perc/`).

### Privilege model

- The **unit does not set `User=`**; systemd starts the unit as root.
- Install scripts chown the Tomcat deployment tree to the install-directory owner
  and install the catalina-based init helper used by `ExecStart` (same as the
  historic init.d-only path).
- See comments in `dts-tomcat.service.in` (contract: `User=` present or documented).

## Root requirement and non-root / dry-run limitations

`DTSProductionService.sh` and `DTSStagingService.sh` **require root** (`id -u` must
be `0`). They write under `/etc/systemd/system`, `/etc/init.d`, `/etc/default`, and
run directories, then run `systemctl daemon-reload` / `enable`.

|               What you need               |                                  Non-root / dry-run                                  |
|-------------------------------------------|--------------------------------------------------------------------------------------|
| Live install, enable, start, uninstall    | **Not supported** without root                                                       |
| Inspect unit template keys before install | **Yes** — read `dts-tomcat.service.in` next to this README                           |
| Verify flags and selection logic          | **Yes** — read `DTSProductionService.sh` / `DTSStagingService.sh` (no host writes)   |
| Structural contract tests (CI / dev)      | **Yes** — Maven tests; no root, no live systemd                                      |
| Preview generated unit without installing | **Manual** — copy template, substitute placeholders offline (no product `--dry-run`) |

There is **no** `--dry-run` installer flag. Offline review of the template + scripts is
the supported dry-run path (see checklist below).

The QA automation systemd container soak (`perc-devctl qa-service-lifecycle --product dts`
in the source tree) drives real in-container `systemctl enable/start/stop/restart/status`
+ `journalctl`, checks the shipped `Deployment/Server/` role script + `dts-tomcat.service.in`
layout, verifies `TimeoutStartSec=1800` plus a controlled slow start and the
Debian/Ubuntu `systemctl enable` SysV rc link sync, and exercises `--initd` rejection,
uninstall + no-leftover checks, and seeded legacy init.d-only → systemd migration on
install. Bare-metal SELinux/AppArmor policy validation remains release validation.

## Dry-run install checklist (no live root)

1. **Confirm artifacts ship** at the DTS product surface / `Deployment/Server/` layout
   after packaging: `dts-tomcat.service.in`, `DTSProductionService.sh`,
   `DTSStagingService.sh`, this `README-systemd.md`.
2. **Contract keys** in `dts-tomcat.service.in` (same table as CMS; see
   `specs/988-linux-systemd-services/contracts/systemd-unit-contract.md`):
   - `Type=forking`, `PIDFile=`, `EnvironmentFile=`, `ExecStart`/`ExecStop`
   - `TimeoutStartSec` ≥ 900 (default **1800**), journal stdout/stderr
   - `WantedBy=multi-user.target`, `After=network.target`
   - Privilege model documented
3. **Flags**: both installers document `--systemd`; `--initd` is rejected as removed (GH-1976).
4. **Systemd-only**: systemd path keeps the init.d helper only for ExecStart and the
   installer skips chkconfig/update-rc.d; on Debian/Ubuntu `systemctl enable` still syncs
   SysV rc links via `systemd-sysv-install` (see above); a legacy init.d-only install
   (helper present, no unit) is migrated on install.
5. **Run structural tests** (no root):

   ```bash
   cd deliverytiersuite/delivery-tier-suite/delivery-tier-distribution
   ../../../mvnw test -Dtest=DtsSystemdUnitTemplateTest,DtsServiceInstallScriptTest
   ```
6. **Migration rehearsal (document only)**: uninstall → install order below.

## Uninstall

```bash
sudo ./DTSProductionService.sh [ServiceName] uninstall
sudo ./DTSStagingService.sh [ServiceName] uninstall
```

Disables and removes the systemd unit (when present), removes the init.d helper and
default files, clears SysV rc links for that service name (including links synced by
`systemd-sysv-install` on Debian/Ubuntu), and clears the run directory.

## Migration from init.d-only

Reinstall is required, and the installer **migrates** a legacy init.d-only install
for the same service name automatically on install (GH-1976) — provided the legacy
install belongs to this install tree (same `CATALINA_HOME` in `/etc/default/<name>`; a
same-named service from a different tree keeps the uninstall-first refusal). If the
legacy default file is missing or records no home, migration proceeds on the helper
marker alone and logs the home as `unknown`:

1. `sudo ./DTSProductionService.sh PercussionProductionDTS install` — detects the
   legacy helper with no systemd unit, stops the legacy service if running,
   removes its SysV registration and files, then installs and enables the native unit
2. `sudo systemctl start PercussionProductionDTS`
3. `sudo systemctl status PercussionProductionDTS` and
   `journalctl -u PercussionProductionDTS -n 50 --no-pager`

Same pattern for Staging (`DTSStagingService.sh` / `PercussionStagingDTS`). A manual
uninstall → install remains valid, and is still required when a systemd unit
already exists (the installer refuses to layer registrations).

## `--initd` removed (GH-1976)

```bash
sudo ./DTSProductionService.sh PercussionProductionDTS install --initd   # rejected: systemd-only
sudo ./DTSStagingService.sh PercussionStagingDTS install --initd          # rejected: systemd-only
```

Classic SysV/init.d registration is no longer offered. Linux services are
systemd-only; hosts without systemd are unsupported. The generated
`/etc/init.d/<ServiceName>` file remains only as the native unit's
`ExecStart`/`ExecStop` start helper.

## Windows

`.bat` installers are unchanged (Tomcat Windows service).
