---
id: developer-nav-slots-manifest
title: Nav slots manifest authoring
description: Convert standalone assembly slots to manifest-native authoring using perc.nav as the worked example
version: "8.2"
order: 57
tags: [developer, packages, slots, install]
---

# Nav slots manifest authoring

This is the worked example operators copy when converting the next standalone
assembly slot to manifest-native authoring. The reference is `perc.nav`:
four nav slots (`perc.nav.slot`, `perc.nav.image`, `perc.nav.landingPage`,
`perc.nav.subMenu`) with zero `*.slotDef` definition XML on its path
(issue #7389, parent #2626).

The executable version of this checklist is
`Java code: PSSlotDefInstallEmitterTest` (`modules/perc-packages`, 6 tests):
every step below has a test proving it against the real `perc.nav` package
directory. If a step fails on the next slot package, fix the package — do not
weaken the step.

Operator-visible install behavior does not change: the deployer still receives
byte-identical `*.slotDef` install files under the same `SlotDef-N` archive
folders. This walkthrough converts **authoring** only.

## Prerequisites

- The package keeps its deployer identity: `perc.nav.mapping.properties`
  entries (`<name>.slotDef=SlotDef-N`) stay stable so existing customer rows
  are never remapped. Content types (`*.contentType.*`, `*.aclDef`),
  applications, keywords, and stylesheets stay where they are.

## The worked example: `perc.nav`

The manifest lives at
`modules/perc-packages/src/main/resources/Packages/perc.nav/slots/component-package.json`
(`schemaVersion: "1.0"`, id `perc.nav.slots`). Its four `slots[]` entries and
their untouched mapping keys are:

| Slot (`name`) | `guid` | Finder (`finderName`) | Mapping key |
|---------------|--------|------------------------|-------------|
| `perc.nav.slot` | `0-5-511` | `Java/global/percussion/slotcontentfinder/sys_ManagedNavContentFinder` | `perc.nav.slot.slotDef=SlotDef-511` |
| `perc.nav.image` | `0-5-513` | `Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder` | `perc.nav.image.slotDef=SlotDef-513` |
| `perc.nav.landingPage` | `0-5-510` | `Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder` | `perc.nav.landingPage.slotDef=SlotDef-510` |
| `perc.nav.subMenu` | `0-5-516` | `Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder` | `perc.nav.subMenu.slotDef=SlotDef-516` |

All four use `relationshipName: "ActiveAssembly"`, `slotType: 0`,
`systemSlot: false`, and `version: 2`. Associations stay numeric-verbatim
deployer wire IDs (`slotId` / `templateId` / `contentTypeId` triples — for
example `perc.nav.image` allows template `550` with content type `313`).

## 1. Author the slots manifest

One manifest at `slots/component-package.json` carries all standalone slots
in `slots[]`. Each entry records the full install identity the retired
`template-slot` XML carried:

- `name`, `label`, `description`
- `guid` — deployer wire ID in `0-5-N` form (matches `SlotDef-N` in the
  mapping; never invent a new one)
- `finderName`, `finderArguments`, `relationshipName`
- `slotType`, `systemSlot`, `version` (defaults `0` / `false` / `2` when
  omitted)
- `associations[]` — allowed (slot, template, content-type) triples in
  numeric-verbatim deployer wire IDs. Row `id` sequencing is an emitter
  concern (starts at `2`, matching legacy export order).
- `allowedContentTypes[]` and the empty authoring maps (`layout`, `styles`)
  the manifest schema carries alongside the install fields.

`allowedContentTypes[]` names are populated only where the package mapping
proves them (for `perc.nav`: `ContentType-313` → `percNavImage`,
`ContentType-314` → `percNavon`, `ContentType-315` → `percNavTree`).
Association IDs that do not resolve to a packaged content type stay
wire-only — do not guess names. (For example `perc.nav.landingPage`'s
associations reference content types `303`–`316` that the package does not
name in `allowedContentTypes[]`; the triples are still emitted verbatim.)

Copy the identity from the retired XML (or a fresh install's export), never
from memory: the emitter fails closed on missing install identity instead of
guessing (see Troubleshooting).

## 2. Prove byte-identical install output

`Java code: PSSlotDefInstallEmitter` materializes `<name>.slotDef` files at
package-build time (`PSPackageBuilder` staging
— `stageModernSlotInstallArtifacts`, before mapping reorganize), so the
deployer path (`PSSlotDefDependencyHandler`) is untouched. The emitter only
acts when the package root has modern sources (`slots/component-package.json`
present) **and** no committed `*.slotDef` remains; the parity bar:

- Every emitted file matches the retired source byte-for-byte (golden copies
  live under `modules/perc-packages/src/test/resources/slotxml/expected/`:
  `perc.nav.slot.slotDef`, `perc.nav.image.slotDef`,
  `perc.nav.landingPage.slotDef`, `perc.nav.subMenu.slotDef`).
- Every `*.slotDef` key in the untouched mapping has a materialized file.
- Packages that still commit `*.slotDef` are left alone (legacy wins); slots
  missing install identity (guid, finder, relationship) fail the build
  instead of emitting guessed XML.

Run the proof directly — it scans the real ship tree, not synthetic fixtures:

```bash
cd modules/perc-packages
../../mvnw test -Dtest=PSSlotDefInstallEmitterTest -Dsurefire.failIfNoSpecifiedTests=false
```

## 3. Delete the legacy sources and recount

Delete the retired `*.slotDef` files, then recount: zero `*.slotDef` may
remain under `Packages/`. `PSSlotDefInstallEmitterTest` scans the real ship
tree and fails on any leftover.

Only delete after step 2 passes: while a committed `*.slotDef` exists the
emitter stays idle (legacy wins), so deleting first without a proven
manifest would silently drop the slot from the package build.

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| Package builds but a slot never installs | A committed `*.slotDef` still exists, so legacy authoring wins and the emitter writes nothing | Finish step 3 (delete the legacy files) after step 2 passes, then rebuild |
| `PSSlotDefException: ... without slot name` / missing guid, finder, or relationship | A `slots[]` entry omits install identity; the emitter fails closed rather than guessing | Copy `guid` / `finderName` / `relationshipName` from the retired XML or a fresh export |
| Byte-parity test fails on association rows | Row ordering/numbering drifted from the legacy export | Keep legacy export order; the emitter numbers rows from `2` — fix the manifest association order, do not relax the test |
| Validator rejects the manifest | Non-positive association IDs or schema errors (`PSComponentPackageManifestValidator`) | Use only positive numeric wire IDs; re-check the `slots[]` entry against the mapping |

## Next packages

Standalone slots in other packages follow the same three steps: author
`slots/component-package.json`, prove parity with the emitter test pattern,
delete the legacy files. If a slot cannot be represented (for example an
install quirk with no manifest field), record an explicit retain disposition
on the parent epic instead of converting — the same rule the Page/Widget
mass conversions used.

## Related

- [Extensions & packages](id:developer-extensions)
- [Product page packages](id:developer-page-packages)
- [Developer Slots](id:admin-developer-slots)
- [Package Manager](id:admin-package-manager)
