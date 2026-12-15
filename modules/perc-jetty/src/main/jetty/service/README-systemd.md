# Percussion CMS Linux service (systemd)

## Overview

On modern Linux hosts, `install-jetty-service.sh` installs a **native systemd unit**
for the CMS Jetty process (default name `PercussionCMS`). SysV/init.d remains
available as:

### Dual-ship policy (keep init.d until soak)

**Both** the native systemd unit path and the classic init.d path ship together
(dual-ship). Do **not** remove product init.d until a live Linux install soak has
been signed off and ops review completes (see GH-1978 residual soak; GH-1976
deprecation is out of scope until then). Packaging regression tests under
`com.percussion.jetty.service.ServiceDualShipPackagingTest` guard this surface.

1. **Start helper** — `ExecStart` / `ExecStop` always invoke `/etc/init.d/<ServiceName>`
   even when a native unit is registered. The installer does **not** call
   chkconfig / update-rc.d on the systemd path, but because that helper exists,
   `systemctl enable <ServiceName>` on Debian/Ubuntu invokes
   `systemd-sysv-install enable <ServiceName>` and creates classic SysV rc boot
   links alongside the native enablement link — see **SysV rc link sync on
   Debian/Ubuntu** below.
2. **Fallback** — when systemd is absent, or when forced with `--initd`.

This addresses [GitHub issue #962](https://github.com/intersoftdatalabs-in/percussioncms/issues/962)
(parent of slice [#1977](https://github.com/intersoftdatalabs-in/percussioncms/issues/1977)):
short start timeouts and empty journals when systemd wraps LSB init scripts during
long post-upgrade startups.

**init.d is not removed** by this feature. Do not delete SysV scripts or the
`--initd` path when operating dual-ship hosts.

## Deprecation status (GH-962 slice 4 / #1976)

**init.d is NOT deprecated or removed by this release.** Dual-ship (native systemd
unit **plus** the classic init.d start helper and `--initd` fallback) remains the
**permanent policy** until operations explicitly decides otherwise.

- **Prerequisites for any deprecation** (not yet met): a signed-off live Linux
  dual-ship soak (GH-1989) **and** a written operations decision recorded on
  #962 or #1976 (keep dual forever vs. deprecation timeline vs. init.d-only
  for non-systemd hosts).
- **Escape hatch retained:** `--initd` continues to force classic SysV/init.d
  registration and writes **no** native unit file. The init.d helper under
  `/etc/init.d/<ServiceName>` is still installed on the systemd path as the
  `ExecStart`/`ExecStop` target.
- **No removal in this slice:** `install-jetty-service.sh --initd`, SysV boot
  registration (`chkconfig`/`update-rc.d`), and `/etc/init.d` helper generation
  are all retained. Forcing `--initd` on a systemd-capable host prints an
  informational notice only; it does **not** fail or change behavior.
- **Upgrade path:** existing `/etc/init.d/PercussionCMS` (and DTS) customers are
  unaffected. To move a host to the native unit, uninstall then install again
  (see **Migration from init.d-only installs** above); do not layer registrations.

If operations later approves a deprecation timeline, it will be announced in this
README and the product help site before any removal ships. Until then, treat
dual-ship as permanent.

## Install flags

|    Flag     |                                        Behavior                                         |
|-------------|-----------------------------------------------------------------------------------------|
| (default)   | Prefer native systemd when `/run/systemd/system` exists and `systemctl` is available    |
| `--systemd` | **Require** systemd; fail install if not available                                      |
| `--initd`   | Force classic init.d / chkconfig (or update-rc.d) registration; **no** native unit file |
| both flags  | Rejected (`Cannot combine --systemd and --initd`)                                       |

## Install (systemd — default when available)

```bash
# Must run as root (or via sudo). There is no --dry-run flag.
sudo ./install-jetty-service.sh [ServiceName] install
# optional flags:
#   --systemd   require systemd (fail if missing)
#   --initd     force classic init.d / chkconfig path
```

Prompts for the run-as user (same as before), writes:

|   Artifact   |                                                                 Path                                                                  |
|--------------|---------------------------------------------------------------------------------------------------------------------------------------|
| Environment  | `/etc/default/<ServiceName>`                                                                                                          |
| Start helper | `/etc/init.d/<ServiceName>` (from `jetty/defaults/bin/rxjetty.sh`; used by ExecStart; installer does not call chkconfig/update-rc.d on systemd hosts, but Debian/Ubuntu `systemctl enable` syncs SysV rc links via `systemd-sysv-install`) |
| Unit         | `/etc/systemd/system/<ServiceName>.service`                                                                                           |

The start-helper template ships at `<rxDir>/jetty/defaults/bin/rxjetty.sh` (GH-1983). Install
substitutes `${rxjetty_service}` into `/etc/init.d/<ServiceName>` for **both** systemd and
`--initd` paths. Service install hard-fails if that template is missing.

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
`systemctl`. That proves install / `--initd` / uninstall / init.d→systemd migration and
that the rendered unit keeps `TimeoutStartSec=1800`. The QA automation systemd container
soak (`perc-devctl qa-service-lifecycle --product cms` in the source tree) additionally
drives real in-container `systemctl enable/start/stop/restart/status` + `journalctl`,
checks the shipped `jetty/service/` layout, verifies `TimeoutStartUSec`, a controlled
slow start, and the Debian/Ubuntu `systemctl enable` SysV rc link sync, and repeats
`--initd` only + uninstall + migration. Neither soak removes init.d; bare-metal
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
3. **Flags**: script documents `--systemd` and `--initd`; both together must fail.
4. **Init.d retained**: systemd path keeps `/etc/init.d/<name>` as ExecStart helper and
   the installer skips chkconfig/update-rc.d; on Debian/Ubuntu `systemctl enable` still
   syncs SysV rc links via `systemd-sysv-install` (see above); `--initd` registers
   classic boot directly via chkconfig/update-rc.d.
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

Always **uninstall then install** (do not layer a second registration on the same name):

1. `sudo ./install-jetty-service.sh PercussionCMS uninstall` (stops service if running)
2. `sudo ./install-jetty-service.sh PercussionCMS install` (picks systemd when available)
3. `sudo systemctl start PercussionCMS`
4. `sudo systemctl status PercussionCMS` and `journalctl -u PercussionCMS -n 50 --no-pager`

## Force init.d (no systemd unit)

```bash
sudo ./install-jetty-service.sh PercussionCMS install --initd
```

Use when the host has no systemd, or when operators intentionally keep SysV-only
boot registration. The init.d script remains the start helper on the systemd path
as well — forcing `--initd` only changes **boot registration**, not the existence
of the helper script on a later native-unit reinstall.
