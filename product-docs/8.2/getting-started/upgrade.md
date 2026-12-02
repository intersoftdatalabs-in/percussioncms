---
id: upgrade-overview
title: Upgrade Overview
description: How to upgrade to Percussion CMS 8.2
version: "8.2"
order: 30
tags: [upgrade, admin]
---

# Upgrade Overview

This page describes upgrade planning into Percussion CMS **8.2**. Always follow the release notes
and installer guidance for the exact build you are deploying.

## Before you upgrade

1. **Inventory** current CMS and DTS versions, OS, JDK, and database platform.
2. **Read** the target release notes for breaking changes, property renames, and required JDK level (**JDK 21** for 8.2; prefer **JDK `21.0.13.1` or later** such as Eclipse Temurin `21.0.13.1+2` for **CVE-2026-114938**).
3. **Back up**:
   - Install tree configuration (Jetty base, `rxconfig`, server properties, custom extensions)
   - Database(s)
   - Published output if you need a rollback snapshot of delivery files
4. **Schedule** maintenance: upgrades typically require a CMS (and often DTS) outage window.
5. **Validate** on a lower environment that mirrors production data shape before production.

## Recommended paths

| From | Guidance |
|------|----------|
| **8.1.x** | Preferred path into 8.2. Apply latest 8.1.x security patches first when possible, then run the 8.2 installer upgrade mode against a clone of production. |
| **Older 8.x / CM1 lineage** | Plan multi-hop upgrades (stable intermediate releases) rather than jumping multiple major lines at once. Engage Intersoft support for complex multi-version leaps. |
| **Customized installs** | Catalog custom Java extensions, XSL/variants, WebUI overlays, and third-party JARs; recompile against the 8.2 toolchain (JDK 21) and retest. Existing **Legacy / XSL** (`legacyAssembler`) templates **keep running** — 8.2 does not force conversion on upgrade. Prefer HTML-first, Markdown, or Velocity for new work; see [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler). Customer **Widget / Page / Gadget definition XML** without a modern package now fails with a clear error instead of loading (dual-run retired, #2852). Convert incrementally before relying on those ids — see [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run). |

## Upgrade steps (high level)

1. Put the system in maintenance (stop traffic, freeze content freezes if required by policy).
2. Stop CMS and DTS services cleanly.
3. Take final backups.
4. Run the **8.2 installer** in upgrade/update mode for the existing install root (or follow the package-specific silent upgrade flags).
5. Allow schema / tablefactory and package install steps to complete; capture logs.
6. Re-apply environment-specific configuration only when the installer does not preserve it (custom ports, reverse proxy headers, TLS keystores, external auth). If upgrading an existing **DTS** install whose `Deployment/Server/bin/setenv.*` scripts or Windows Procrun service registration (`PercussionProductionDTS` / `PercussionStagingDTS`) were preserved across upgrades, verify `-XX:-UseBASE64Intrinsics` is active as described in [Server operations](id:admin-server-ops).
7. Start services; run smoke tests (login, open Site, edit page, publish sample, DTS widgets if used).
8. Monitor logs for extension load failures and missing resources.

## Default embedded repository (Derby → H2)

Apache Derby is retired upstream. Percussion CMS and DTS **new installs** default to multiuser **H2** (no Derby Network Server / port **1527** on the default path).

| Your repository backend | On 8.2 upgrade |
|-------------------------|----------------|
| **Product-managed Derby** (embedded or ClientDriver) | Automatic **Derby → H2** migration after a required **backup gate** |
| **Already on H2** | No re-migration |
| **MySQL / SQL Server** (or other external enterprise DB) | **Unchanged** — no embedded migrator pump/cutover |

If you are on product-managed Derby:

1. Schedule a maintenance window sized for repository volume.
2. Satisfy the backup gate: product offline pre-migration backup **or** a verified external offline backup plus  
   `-Dperc.migration.externalBackupConfirmed=true`.
3. Complete the supported upgrade; confirm the durable migration report outcome (for example under `rxconfig/Installer/migration-report-CMS.properties`).
4. Keep pre-migration Derby files until you deliberately clean them up (the product does not auto-delete residue).

New defaults do **not** promise Derby Network Server / DRDA remote access. Steady-state backup for the default embedded repository remains **offline only**.

> **Troubleshooting — server fails to start after a Derby → H2 upgrade** with
> `Driver org.h2.Driver claims to not accept jdbcUrl` showing a URL broken across lines
> (`jdbc:`, `h2`, `:` on separate lines): the preserved 8.1.x `jetty/base/etc/perc-ds.xml`
> built the JDBC URL from literal text, and Jetty concatenates that whitespace verbatim.
> Current 8.2 builds repair the file automatically during upgrade/install datasource
> configuration (the URL is rebuilt via `buildConnectionUrl`). If you hit this on an older
> pre-release build, re-run the installer upgrade step to regenerate the datasource
> configuration, or replace the `<Set name="jdbcUrl">` block in `perc-ds.xml` with the
> `buildConnectionUrl` call form from a fresh 8.2 `perc-ds.xml`, then restart.

Background: Apache Derby retirement and the Derby → H2 migration (issue **#548**).
If you hit migration problems, file a support ticket with the durable migration-report outcome
and upgrade-log excerpts attached (never attach files containing passwords).

## Customer definition XML (dual-run, retired)

8.2 does **not** require converting every customer Widget / Page / Gadget definition XML
file on upgrade day. Runtime selection is **modern-only** (dual-run retired, #2852):
a `component-package.json` wins even if old XML remains on disk; XML without a modern
package is **never loaded** — those ids fail with a clear retired-legacy error naming
the compiler path.

After the installer upgrade:

1. Inventory **your** leftover XML under the install `rxconfig` Widgets / Pages / Gadgets
   directories (not product engineering inventories). Prefer the automated
   report-only detector (startup `WARN` plus the
   `PSLegacyDefinitionXmlDetector` CLI — findings never block startup);
   cookbook step 1 has the commands.
2. Convert → deploy modern packages on a lower environment, then smoke.
3. Remove XML only for ids that now have a modern package.
4. There is no shim to keep and no waiver path for unconverted ids — convert remaining
   customer XML with the cookbook below; unconverted ids error until converted.

Linear runbook (start here): [Legacy definition XML upgrade path](id:admin-legacy-definition-xml-upgrade-path) — detect → dry-run → migrate → verify.
Deep cookbook: [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run).
Do not confuse this with retired **dual-ship** page `*.templateDef` files — see
[Product page packages](id:developer-page-packages).

## Rich-text control rename (`sys_tinymce` → `sys_default_richtext_editor`)

The widget-builder rich-text control was renamed to
`sys_default_richtext_editor` (#6834, owner decision 2026-11-24). The
installer migrates existing installs automatically: during upgrade it scans
the installed `ObjectStore/**/*.xml` tree and
`rxconfig/Server/ContentEditors/shared/**/*.xml`, replacing
`sys_tinymce` ControlRefs with `sys_default_richtext_editor` (legacy
`sys_TinyMCE` / `sys_EditLive` names chain through the same pass). No manual
content-type edit is needed.

Stored types that still declare `sys_tinymce` keep rendering through the
TipTap mapping either way, so an install that missed the replacement pass
still edits and publishes. If you customized or copied a shipped content
type outside `ObjectStore` (or kept one under source control), apply the
same rename there. Details: [Classic `sys_tinymce` control retired and
renamed](id:developer-widget-editor).

Restarting (or re-running upgrade over) an install that never had the legacy
`rx_resources/tinymce` tree is safe: the pre-upgrade backup step skips when
the directory is absent instead of failing the install (#7264). Installs that
still carry the legacy tree keep the existing
`rx_resources/tinymce_811Upgrade_BAK` backup behavior.

## Retired product widgets

- **Legacy Calendar widget (`percCalendar`) removed.** The FullCalendar
  1.6.7-based Calendar widget is retired and no longer installs or appears
  in the widget catalog. Pages that used it should switch to
  **Calendar 2.0** (`percCalendarTwo`), which renders the same
  `percCalendarAsset` items on the maintained FullCalendar v6.1.15 line
  (#6919). The shared calendar content type and its editor controls are
  unchanged by the removal; the Calendar 2.0 runtime payload itself moved
  from the end-of-life 2.x line to v6 — see [Calendar 2.0 widget
  runtime](id:developer-calendar-widget).

  > **Calendar 2.0 styling contract (unchanged).** Calendar 2.0 pages keep
  > their responsive toolbar stacking (narrow-viewport overrides) and the
  > print stylesheet exactly as shipped — no template or site-CSS action is
  > needed on upgrade for the widget's bundled styling. The FullCalendar v6
  > runtime renames several hooks (toolbar sections are `.fc-toolbar-chunk`,
  > theme button classes changed): the widget's own styles were retargeted
  > with the migration, but custom site CSS targeting the renamed hooks
  > (for example `.fc-toolbar .fc-left`) must be reviewed and updated —
  > see [Calendar 2.0 widget runtime](id:developer-calendar-widget).

- **Responsive base templates (`perc.resp.*`) removed.** The
  `perc.responsiveTemplates` package (Banded / Basic / plain, Foundation
  4.x) no longer installs and is dropped from all installer package
  lists. Sites already upgraded keep their existing `perc.resp.*`
  template definitions as ordinary templates — they are simply no
  longer refreshed by the installer. Published pages lose the
  system-emitted Foundation 4.x includes
  (`/web_resources/cm/foundation/js/foundation.min.js`,
  `foundation.min.css`, `normalize.css`) and the responsive viewport
  meta tag; add your own responsive framework (Foundation 6 via npm is
  recommended) or the viewport tag to the affected templates if you
  still need them. The `overrideSystemFoundation` site flag has been
  removed: it no longer appears on the Site REST/JSON surface, and the
  legacy `OVERRIDE_FOUNDATION` database column (where present from an
  earlier version) is ignored on upgrade.

- **NavBar hoverIntent renamed with compat aliases.** The NavBar widget
  payload now ships the hoverIntent bytes under canonical names
  (`/web_resources/widgets/navBar/js/perc-hover-intent.js` for preview,
  `perc-hover-intent.min.js` for publish). Byte-identical copies stay
  published at the original filenames (`hoverIntent.js` /
  `hoverIntent.min.js`), so already-published pages and custom templates
  that reference the old URLs keep working with no action. Use the
  `perc-` names for any new template references.

## Post-upgrade smoke tests

- [ ] Login and role-based navigation work.
- [ ] Finder shows Sites and folders; open a representative page and asset.
- [ ] Workflow transitions complete without server errors.
- [ ] Publish to a non-production location succeeds.
- [ ] REST health / authenticated sample call succeeds if you integrate headlessly.
- [ ] DTS endpoints used by the site respond as before.
- [ ] Open **Admin → System Tools → Auth & MFA Readiness** to verify transactional auth mail, `auth.publicBaseUrl`, cluster `.key` fingerprint parity, and account email readiness before enabling cohort or required MFA (see [Authentication, MFA, and Recovery Readiness](id:admin-authentication-mfa)).

## Rollback notes

True in-place rollback depends on how far schema and package updates progressed. Prefer:

1. Restore database from pre-upgrade backup.
2. Restore install tree (or reinstall previous version into a clean path and restore config).
3. Restore publish targets if delivery files were partially overwritten.

Document your environment-specific rollback runbook before production cutover.

## Related

- [Installation Overview](id:install-overview)
- [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler) — no forced XSL conversion on 8.2 upgrade
- [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run) — customer Widget/Page/Gadget XML → modern packages
- [Product page packages](id:developer-page-packages) — dual-ship vs dual-run
- [Server operations](id:admin-server-ops)
- [Publishing](id:admin-publishing)
