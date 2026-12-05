---
id: admin-legacy-definition-xml-upgrade-path
title: Legacy definition XML upgrade path
description: End-to-end operator runbook for customer Widget, Page, and Gadget definition XML on 8.2 — detect, dry-run, migrate, deploy, verify
version: "8.2"
order: 49
tags: [admin, upgrade, packages, migration, widgets, dual-run]
---

# Legacy definition XML upgrade path

Percussion CMS **8.2** loads **modern component packages only**. Customer
Widget, Page, and Gadget definition XML left over from earlier releases is
**never loaded at runtime** (dual-run retired, #2852; gadget registry fallback
retired separately, #5810): an id with no modern package fails with a clear
error naming the retired XML and the compiler path. This page is the single
linear runbook — **detect → dry-run report → migrate → deploy → verify →
remove XML** — an operator can follow without agent help.

Companion pages:

- [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run) —
  the deep cookbook (every CLI flag, retired-status history, fleet gates).
- [Template normalization migration guide](id:admin-template-normalization-migration) —
  what normalization does to each definition kind, with before/after samples.
- [Upgrade Overview](id:upgrade-overview) — installer upgrade, backups, smoke tests.

Work on a **clone or lower environment** that mirrors production package shape.
Back up the install tree and database first (see [Upgrade Overview](id:upgrade-overview)).

## Step 0 — Prerequisites

- CMS install (or staging copy) reachable on the host.
- A checkout of this repository with `modules/perc-packages` compiled
  (JDK 21, repo Maven wrapper). All commands below run from `modules/perc-packages`.
- A directory for change-record reports (for example `C:\cms-upgrade\reports`
  or `/srv/cms-upgrade/reports`).

## Step 1 — Detect (shim-1, report-only)

The `perc-packages` `com.percussion.packages.shim.PSLegacyDefinitionXmlDetector`
scans one install root (or package source directory) for legacy Widget
(`<Widget>`), Page (`<assembly-template>`), and Gadget (`<gadgets>`) definition
XML under `rxconfig/Widgets|Pages|Gadgets` (plus the
`sys__UserDependency--rxconfig/` staging layout). It names every legacy file
found, records malformed XML as findings instead of failing, and **migrates
nothing** — findings never block startup. The same detector runs automatically
at server startup / widget repository poll: one `WARN` names the legacy files
still on disk with this convert path, then the server keeps starting. Treat
that warning as the convert list, not a startup failure.

**Windows** (from `modules/perc-packages`):

```bat
..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.shim.PSLegacyDefinitionXmlDetector ^
  -Dexec.args="C:\path\to\install-root"
```

**Linux / macOS** (from `modules/perc-packages`):

```bash
../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.shim.PSLegacyDefinitionXmlDetector \
  -Dexec.args="/path/to/install-root"
```

Record the definition **ids / file stems** you own. Skip product ids that
already have modern packages under `Packages` / `Modern`. Do **not** paste
customer inventories, host paths with secrets, or support dumps into a shared
runbook.

## Step 2 — Dry-run report (shim-2, writes nothing)

The shim-2 unified entry point
`com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun` scans one
install root with the Step-1 detector, then simulates each finding through its
upgrade compiler **in memory** — Widget XML through
`PSWidgetXmlCompiler`, Page XML through the page dry-run (parse → compile →
readback → parity), Gadget registry XML through `PSGadgetRegistryCompiler` —
and reports per file **MIGRATED** (with the would-be manifest / template
shape), **NEEDS_OPERATOR_DECISION** (with the compiler reason), or **SKIPPED**
(malformed input, with the reason).

**Windows:**

```bat
..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun ^
  -Dexec.args="C:\path\to\install-root C:\path\to\reports"
```

**Linux / macOS:**

```bash
../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun \
  -Dexec.args="/path/to/install-root /path/to/reports"
```

The optional second argument archives the report pair
`legacy-definition-xml-dry-run.md` + `legacy-definition-xml-dry-run.txt`
under the directory you choose. **Keep that pair with the change record**:
MIGRATED rows are the convert list; NEEDS_OPERATOR_DECISION rows name what to
fix first; SKIPPED rows are malformed files to repair before converting.

Page-only detail (same verdict model, per package): `PSPageXmlMigrationDryRun`
exposes `Report#writeTo(Path)`, which persists `migration-dry-run.md` plus
`migration-dry-run.txt` — READY rows are the convert list, BLOCKED rows name
what to fix first (for example an unregistered assembler).

## Step 3 — Migrate (compile modern packages)

The compilers **read** legacy XML as upgrade input and **emit**
`component-package.json` plus artifacts. Run one staging package directory at
a time (a staging copy of the customer package, or a folder containing
`rxconfig` / `Widgets` XML, which the compiler also accepts).

**Widget** (`com.percussion.packages.widgetxml.PSWidgetXmlDualShip`):

**Windows:**

```bat
..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.widgetxml.PSWidgetXmlDualShip ^
  -Dexec.args="materialize-modern C:\path\to\staging\customer-package"
```

**Linux / macOS:**

```bash
../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.widgetxml.PSWidgetXmlDualShip \
  -Dexec.args="materialize-modern /path/to/staging/customer-package"
```

**Page** (`com.percussion.packages.pagexml.PSPageXmlDualShip`, same
`materialize-modern <packageDir>` arguments). The page compiler reads
**root-level `*.templateDef`** files in the staging package directory (the
`materialize-modern` bootstrap layout — the Step-2 dry-run scans this layout
too, in addition to the detector glob). If Steps 1–2 surfaced page XML under
`rxconfig/Pages/*.xml`, stage each file as `<packageDir>/<stem>.templateDef`
first (same `<assembly-template>` XML, compiler-readable name), then run the
command below. Prefer
[native page install](id:developer-page-packages)
(`page.installMode=native`) when you rebuild a `.ppkg`.

Review the generated manifest (`schemaVersion` `1.0`, stable `id`, templates /
content types as required). Fix compile errors on the **XML input** or the
emitted sources before deploy. Gadget registry entries compile to one manifest
per gadget plus a `gadget-catalog.json` index via
`com.percussion.packages.gadgetxml.PSGadgetRegistryCompiler#compile(Path, String)`
(static API — no CLI `main` on tip, so prove compilability with the Step-2
dry-run, which runs the same compiler in memory); deploy the resulting
per-gadget manifests and catalog entry where `GadgetRegistry` loads its modern
`gadget-catalog.json` (classpath), not under `Packages` / `Modern` or
`widgetDao.modernPackageRoots` — see
[Convert definition XML (dual-run)](id:admin-definition-xml-dual-run) for the
deep reference.

## Step 3A — Apply migration (opt-in, shim-4, backup + report)

When every Step-2 row for an install root is **MIGRATED**, the shim-4 entry
point `com.percussion.packages.shim.PSLegacyDefinitionXmlApplyMigration`
executes that plan instead of describing it. It is **opt-in and backup-gated**:
without the leading `--apply` flag the command refuses and writes nothing,
and without a backup directory it refuses as well (fail-closed ordering —
the snapshot completes before any modern package is written).

What one run does:

1. Re-runs the Step-2 dry-run in memory (same verdicts, same report shape).
2. Snapshots **every** scanned definition XML file — migrated,
   needs-decision, and skipped alike — under the backup directory,
   preserving the layout relative to the install root, plus a
   `backup-manifest.txt` inventory.
3. Converts each **MIGRATED** entry with the same compiler the dry-run used
   (Widget → `PSWidgetXmlCompiler`, Page → `PSPageXmlCompiler`, Gadget →
   `PSGadgetRegistryCompiler`) into the output root: `widgets/<stem>` and
   `pages/<stem>` hold `component-package.json` plus text artifacts;
   `gadgets/` holds `gadget-catalog.json` plus `gadgets/<id>/` manifests.
   NEEDS_OPERATOR_DECISION and SKIPPED entries produce no output.
4. Prints the dry-run-format report (byte-identical rendering to Step 2 over
   the same inputs) and a rollback note naming the backup and the outputs.

The scanned install tree is **never modified**: legacy XML stays in place
until you verify and remove it per Step 6. To roll back, copy the backup
tree back over the scanned root (preserving relative paths) and delete the
written outputs named in the rollback note.

Two fail-closed guards: the backup and output directories must sit **outside**
the scanned install root (compared by symlink-resolved real path — a symlinked
alias of the install root is rejected too), and the backup directory must be
fresh (a previous run's `backup-manifest.txt` refuses reuse, so retries cannot
destroy the rollback point). The preflight refuses when distinct legacy inputs
would land at the same output directory — for example the same file stem in
`rxconfig` and `sys__UserDependency--rxconfig` layouts, or two gadget
registries sharing one catalog directory — and when an output directory is
already occupied by an earlier run or operator customization (never overwritten
in place). Convert one input at a time with a per-input output root,
or remove the duplicate legacy file first.

**Windows** (from `modules/perc-packages`):

```bat
..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.shim.PSLegacyDefinitionXmlApplyMigration ^
  -Dexec.args="--apply C:\path\to\install-root C:\path\to\modern-output C:\path\to\backup"
```

**Linux / macOS** (from `modules/perc-packages`):

```bash
../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.shim.PSLegacyDefinitionXmlApplyMigration \
  -Dexec.args="--apply /path/to/install-root /path/to/modern-output /path/to/backup"
```

Append a fifth argument (gadget catalog version, default compiler default)
and a sixth (report directory) when you need them: the report directory
receives the `legacy-definition-xml-dry-run.md` + `.txt` pair plus
`legacy-definition-xml-apply-rollback.txt`. **Archive that triple with the
change record** next to the Step-2 pair.

## Step 3B — Install/upgrade-time gate (warn, not fail-closed, shim-5)

The `perc-packages`
`com.percussion.packages.shim.PSLegacyDefinitionXmlInstallGate` surfaces the
Step-1 detector at install / upgrade time so a legacy-positive tree cannot
pass silently. It runs the same scan as Step 1 over the install root, prints
a `Legacy definition-XML install gate` block for the install log, and **never
fails closed on legacy presence**: a legacy-positive tree renders as `WARN`
(install continues) with the file list, the per-kind counts, and the Step-3A
shim-4 opt-in command. A clean tree renders as `CLEAN` and asks for nothing.

The gate runs **automatically** in both installer chains: `install.xml`
`install.chain` (fresh installs) and `upgrade.chain` (upgrades) invoke
`rxconfig/Installer/migration_legacy_definition_xml.xml`
(`checkLegacyDefinitionXml`) after `updateConfiguration`, via the Ant task
`com.percussion.ant.install.PSLegacyDefinitionXmlGate`. The task appends the
verbatim verdict block to `rxconfig/Installer/install.log` under the install
root and degrades loudly — never aborts — when the gate jar is absent
(partial layouts) or the scan itself fails.

Operators who must defer the conversion record an explicit waiver so the
deferral stays auditable: pass
`-Dlegacy.definition.xml.waived=true` to the installer/upgrade Ant invocation
(or set the `waived` attribute where the gate task is declared). The waiver
changes nothing about the scan — it only records
`Operator waiver recorded: --waive-legacy-definition-xml` in the install-log
block. Legacy ids keep failing with the retired-legacy error until converted,
waiver or not.

The same gate is also available as a manual pre-flight check (same text as
the automatic block), for staging rehearsals outside the installer:

**Windows** (from `modules/perc-packages`):

```bat
..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.shim.PSLegacyDefinitionXmlInstallGate ^
  -Dexec.args="C:\path\to\install-root"
```

To record a deferral:

```bat
  -Dexec.args="--waive-legacy-definition-xml C:\path\to\install-root"
```

**Linux / macOS** (from `modules/perc-packages`):

```bash
../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.shim.PSLegacyDefinitionXmlInstallGate \
  -Dexec.args="/path/to/install-root"
```

To record a deferral:

```bash
  -Dexec.args="--waive-legacy-definition-xml /path/to/install-root"
```

Pass a second path operand to append the verdict block straight to the
install log (same text as the console output, via
`PSLegacyDefinitionXmlInstallGate#recordInInstallLog` — parents created
when missing, existing log content preserved):

```bash
  -Dexec.args="/path/to/install-root /path/to/install.log"
```

Append the printed `Legacy definition-XML install gate` block to the install
log verbatim — it already contains the file list, the waiver record, and the
Step-3A pointer. Design-UI deprecation surfacing is a separate follow-on
slice, not this command.

## Step 4 — Deploy modern (keep XML until smoke passes)

1. Stage the modern tree on the CMS host under the install root
   `Packages` → `Modern` → `<packageName>` → `widgets` → `<stem>` →
   `component-package.json` (pages use `pages` → `<id>` instead of `widgets`).
   Gadgets do **not** deploy through `Packages` / `Modern`: place the converted
   per-gadget manifests and the updated `gadget-catalog.json` where
   `GadgetRegistry` loads its modern catalog (classpath).
2. Leave `widgetDao.modernPackageRoots` **blank** unless you need an explicit
   override. Blank uses product defaults: discover `Packages` / `Modern`
   under the deploy directory (and materialize from the product classpath
   when that tree is empty).
3. If you must override, set `widgetDao.modernPackageRoots` to a list of
   package roots separated by the **OS path-list separator**
   (`File.pathSeparator`: `;` on Windows, `:` on Unix). Do not mix those
   list separators with file-path separators.
4. Restart CMS (or wait for the widget repository poll) so selection re-runs.
5. **Do not** delete the matching XML yet.

## Step 5 — Verify (operator checklist)

| # | Check | Pass signal |
|---|-------|-------------|
| 1 | Page / widget that uses each converted id | Edit and preview work on a non-production site |
| 2 | Widget single-source log | INFO `Widget definition single-source selection: modern=…, total=…` — converted ids resolve modern |
| 3 | Gadget load | INFO `Gadget registry single-load selection: … source=…` — modern `gadget-catalog.json` on the classpath; for converted customer gadgets, confirm the catalog entry you deployed is the one counted, not just the unchanged product catalog |
| 4 | Error log | No mass `PSDefinitionSourceNotFoundException` / “expected modern vs legacy” errors for ids you converted |
| 5 | Change record | `legacy-definition-xml-dry-run.md` / `.txt` pair (Step 2) plus `migration-dry-run.md` / `.txt` (page detail) archived; when Step 3A ran, the apply triple (`legacy-definition-xml-dry-run.md` / `.txt` re-render plus `legacy-definition-xml-apply-rollback.txt`) archived alongside; the Step-3B install-gate block (including any waiver record) kept with the install log; every NEEDS_OPERATOR_DECISION / BLOCKED row dispositioned |
| 6 | Rescan provenance | Live `GET .../status` (or `?rescan=true`) `detectionSource` + `stale` recorded with the per-kind counts (`widgetCount` / `pageCount` / `gadgetCount`); a `stale: true` answer is last-known data — retry with `rescan=true` before signing off (#7646) |

Convert incrementally: inventory → compile modern → deploy modern → smoke →
then remove **that** XML.

### Live status over REST (Admin)

Instead of scraping `server.log` for the detector warning, an `Admin`-role
operator can query the same fail-open detector state live (read-only — this
endpoint never migrates, converts, or deletes):

```text
GET /Rhythmyx/services/migration/legacy-definition-xml/status
GET /Rhythmyx/services/migration/legacy-definition-xml/status?rescan=true
```

- Without `rescan`, the response reuses the last widget-repository-poll
  detection (`detectionSource: LAST_POLL`), scanning once (`ON_DEMAND`) only
  when no poll detection has run yet.
- With `rescan=true`, a fresh scan runs first (still fail-open: scan trouble
  degrades to the last-known report, never a 500). A degraded answer is
  marked `stale: true` (with `detectionSource: ON_DEMAND` and a "last-known
  detection" note in `summary`) so a failed rescan is never mistaken for a
  fresh check — retry with `rescan=true` once the underlying trouble clears.
- The body carries per-kind counts (`widgetCount` / `pageCount` /
  `gadgetCount`), malformed count, a bounded `findings` listing (capped at 25,
  `findingsTruncated` tells when more exist), and `guidanceDocIds` pointing
  back at this runbook's companion cookbook. `detectionRan: false` with
  `detectionSource: UNAVAILABLE` means no install root was configured for the
  scan — retry with `rescan=true` once deployed.
- Non-`Admin` callers get `403`; the Design-UI deprecation banner fetches
  this endpoint when the editor opens a legacy-backed template and renders
  the live totals, the per-kind breakdown (`widgets` / `pages` / `gadgets`),
  and the detection provenance (`Detection: …`) next to the counts (#7632
  live counts, #7638 stale note, #7639 kinds + provenance). When the endpoint
  is unreachable the banner keeps its client-side assembler heuristic and
  hides the live rows.

### Rescan provenance vs per-kind counts (#7646)

The per-kind counts (`widgetCount` / `pageCount` / `gadgetCount`,
`legacyFileCount`, `malformedFileCount`) always describe the DAO scan named
by `detectionSource` — never a merged view. Read the counts through the
provenance row that produced them:

| `detectionSource` (+ `stale`) | Provenance | How to read the per-kind counts |
|---|---|---|
| `LAST_POLL`, `stale: false` | Last widget-repository poll | Routine state: per-kind counts are the latest poll; convert the kinds with non-zero counts. |
| `ON_DEMAND`, `stale: false` | Fresh `?rescan=true` scan | Authoritative now-state: per-kind counts reflect the just-run scan; trust them over an older poll. |
| `ON_DEMAND`, `stale: true` | Last-known detection (rescan failed) | Fail-open fallback: per-kind counts are the previous good scan, flagged so a failed rescan is never mistaken for a fresh check — retry with `rescan=true` once the underlying trouble clears. |
| `UNAVAILABLE` (`detectionRan: false`) | No scan ran | No counts to trust yet: configure the install root and retry with `rescan=true`. |

The same provenance labels (`Last poll detection`, `On-demand scan`,
`Last-known detection (rescan failed)`) are available to Design-UI callers
through the Vitest-covered `detectionProvenanceLabel()` /
`countDetectionSourceTransitions()` helpers in
`WebUI/src/main/ts/design/legacyTemplate.ts` (#7646). The legacy-backed
template banner renders them in-editor next to the live per-kind counts via
`DESIGN_MSG.LEGACY_BANNER_LIVE_KINDS` (`Kinds — widgets: {0}, pages: {1},
gadgets: {2}.`) and `DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE`
(`Detection: {0}.`), so an operator can tell a fresh scan from last-known
data without leaving the editor (#7639). The three provenance values are
TMX-keyed (`LEGACY_BANNER_LIVE_PROVENANCE_LAST_POLL`,
`LEGACY_BANNER_LIVE_PROVENANCE_ON_DEMAND`,
`LEGACY_BANNER_LIVE_PROVENANCE_LAST_KNOWN` in `CmsUi.tmx`, English fallback
as shown here), so non-English sessions translate the value while the
`Detection: {0}.` shell stays localizable independently (#7655).

## Step 6 — Remove XML only for converted ids

After smoke/parity on the converted definitions:

1. Remove **those** customer XML files from the install Widgets / Pages /
   Gadgets directories (and from customer package sources you still build).
2. Keep a backup of the XML until you are confident you will not roll back.
3. Repeat for the next id. Do not mass-delete XML for ids that still have no
   modern package.

## Do not

- Reintroduce a legacy Widget / Page XML fallback because an unconverted id
  errors — convert that XML with the Step-3 path instead.
- Treat product/QA “zero legacy on product widgets” as proof your **customer**
  XML is converted. Customer XML without a modern package is now an error,
  not a fallback.
- Convert XSL / `legacyAssembler` templates here — see
  [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler).
- Change native vs dual-**ship** page package build — see
  [Product page packages](id:developer-page-packages).

## Related

- [Upgrade Overview](id:upgrade-overview)
- [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run)
- [Template normalization migration guide](id:admin-template-normalization-migration)
- [Product page packages](id:developer-page-packages)
- [Design templates](id:admin-design-templates)
- [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler)
- [Extensions & packages](id:developer-extensions)
- [Installation Overview](id:install-overview)
- [Glossary](id:reference-glossary)
