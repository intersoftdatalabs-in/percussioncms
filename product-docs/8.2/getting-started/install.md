---
id: install-overview
title: Installation Overview
description: How to install Percussion CMS 8.2
version: "8.2"
order: 20
tags: [install, admin]
---

# Installation Overview

This page summarizes installing Percussion CMS 8.2 on supported platforms. Prefer official
installers from the project **Releases** page when operating a production or QA host.

## Supported platforms

Percussion CMS is a **cross-platform** product. Install, run, and administer on:

- **Windows** (server and developer workstations)
- **Linux**
- **macOS** (typically developer and evaluation hosts)

File paths, scripts, and services differ by OS; use the installer packages and service wrappers
shipped for your platform rather than hard-coding Unix-only paths.

## Prerequisites

| Requirement | Notes |
|-------------|--------|
| **JDK 25** | Runtime and toolchain for the 8.2 line. Set `JAVA_HOME` to a JDK 25 installation. Prefer **JDK `25.0.5.1` or later** (for example Eclipse Temurin `25.0.5.1+2`) to remediate **CVE-2026-114938**; 8.2 also ships `-XX:-UseBASE64Intrinsics` by default as defense-in-depth (see [Server Operations](id:admin-server-ops)). |
| **Supported RDBMS** (production) | Use the database drivers and schemas documented for your release. **New installs** default the product-managed embedded repository to multiuser **H2** (not Derby). External MySQL / SQL Server remain supported. Upgrades from product-managed Derby: see [Upgrade Overview](id:upgrade-overview). |
| **Disk & ports** | Enough space for install tree, content repository, and publish targets; free HTTP(S) ports (defaults vary by install; common developer CMS UI ports include the install-time configured Jetty ports). |
| **Permissions** | Installer/service account needs write access under the install directory and configured data/publish paths. |

## Obtain packages

1. Open the [GitHub Releases](https://github.com/intersoftdatalabs-in/percussioncms/releases) page for this repository.
2. Download the CMS distribution/installer for your platform and the matching **Delivery Tier Service (DTS)** packages if you use dynamic widgets (comments, forms, membership, metadata, polls, and related services).
3. Verify checksums when provided on the release.

Commercial support customers may also receive packages through Intersoft Data Labs channels.

## Install steps (high level)

Exact wizard screens differ by platform, but the flow is consistent:

1. **Stop** any previous CMS instance that would bind the same ports or install path.
2. Run the **CMS installer** (GUI or silent, as documented for that package).
3. Choose install directory, database connection, ports, and admin credentials.
4. Complete installation and start the CMS service (Windows service or Linux systemd unit).
5. Optionally install and configure the **DTS** against the same or related environment.
6. Open the Web UI URL printed by the installer and sign in.

### Linux services (systemd)

Linux services are **systemd-only**: init.d is replaced by systemd (written ops decision
recorded on GH-962 slice 4 / #1976, after the signed-off live install soak). The classic
`--initd` SysV registration path is removed and is rejected with a clear message; hosts
without systemd are unsupported. The generated `/etc/init.d/<unit>` file remains only as
the native unit's `ExecStart`/`ExecStop` start helper.

| Role | Install script (under the install tree) | Default unit name |
|------|-----------------------------------------|-------------------|
| CMS Jetty | `jetty/service/install-jetty-service.sh` | `PercussionCMS` |
| DTS Production | `Deployment/Server/DTSProductionService.sh` | `PercussionProductionDTS` |
| DTS Staging | `Deployment/Server/DTSStagingService.sh` | `PercussionStagingDTS` |

Run the script as root. With no flag, a host that has systemd gets a native unit
(`TimeoutStartSec=1800`, so a long upgrade start is not failed early by the unit timeout)
and the `/etc/init.d/<unit>` file is kept as the `ExecStart`/`ExecStop` helper; the
installer does not call `chkconfig` or `update-rc.d` on that path. On Debian/Ubuntu,
`systemctl enable <unit>` detects that init.d helper and invokes
`systemd-sysv-install enable <unit>` (printing "Synchronizing state of `<unit>.service`
with SysV service script"), which creates classic SysV rc boot links (for example
`/etc/rc2.d/S01PercussionCMS` and `/etc/rc5.d/S01PercussionCMS`) alongside
`/etc/systemd/system/multi-user.target.wants/<unit>.service`. At boot the native unit
wins and no double-start occurs; uninstall removes both the native links and the SysV rc
links. `--initd` was removed (GH-1976) and is rejected; run a plain `install` instead.

After a systemd install:

```bash
systemctl enable --now PercussionCMS
systemctl status PercussionCMS
journalctl -u PercussionCMS -n 100 --no-pager
```

Uninstall with the same script's `uninstall` action. That removes the unit, `/etc/default`
entry, init.d helper, and SysV links for that service name (including links synced via
`systemd-sysv-install` on Debian/Ubuntu). To move a host from a legacy init.d-only install
to systemd, reinstall is required: run `install` again with the same service name and the
installer migrates the existing service (stops the legacy service, removes its SysV
registration, then installs and enables the native unit) when the legacy install belongs
to the same install tree. If a systemd unit already exists — or the same-named legacy
service belongs to a different install tree — uninstall first, then install.

The CMS script's on-host notes are `jetty/service/README-systemd.md`. A developer
user-namespace check (not a substitute for the commands above on a real host) lives in
the source tree as `scripts/linux-service-namespace-soak.sh`. The source tree's QA
automation also provides a real `systemctl`/`journalctl` soak in a systemd-as-PID-1
container (`python docker/scripts/perc-devctl.py qa-service-lifecycle --product cms`,
or `--product dts`) that exercises layout, systemd lifecycle, enable-time SysV rc link
sync (`systemd-sysv-install`), `TimeoutStartSec=1800` plus a controlled slow start,
`--initd` rejection, clean uninstall, and seeded legacy init.d-only → systemd migration
on install. Bare-metal
SELinux/AppArmor enforcement policy validation remains part of release validation.

### Docker / evaluation

Repository `docker/` scripts and the root `docker-compose.yml` support evaluation and QA-style environments (including H2
QA mode for automated testing). Prefer documented `perc-devctl` / compose flows for agent and
developer QA rather than one-off container recipes.

H2 QA cells (`perc-devctl qa-up`) bind-mount `modules/perc-distribution-tree/target/perc-distribution-tree.jar`.
Rebuild that jar with `perc-devctl qa-rebuild-chain` (or `--dist-only` when WAR SNAPSHOTs are already fresh).
The TinyMCE 6.8.6 vendor module (`modules/perc-tinymce`) was removed in #5734, so the
dist tree no longer ships `rx_resources/tinymce` or `sys_resources/tinymce`. If
`qa-up` reports a missing or empty dist jar, run `qa-rebuild-chain` first, then `qa-health`.

## First verification checklist

- [ ] Process is running; no fatal errors in server logs under the install tree.
- [ ] Login page loads over the configured host/port.
- [ ] Admin user can authenticate.
- [ ] At least one Site is visible under **Explorer → Sites** (sample sites from installer
      **Install sample sites** / silent `--demo-sites`, or a site you create via
      **Content → Create Site** — see [Sites & content structure](id:admin-sites)).
- [ ] Version information matches 8.2 (About box or `Version.properties` under the install root).

## Build from source (developers)

To compile the monorepo instead of installing binaries, see
[Build from source](id:developer-build-source). Building is not required for ordinary operator installs.

## Related

- [Upgrade Overview](id:upgrade-overview)
- [Server operations](id:admin-server-ops)
- [Ports & paths](id:reference-ports-paths)
