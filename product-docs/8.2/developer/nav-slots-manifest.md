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
`Java code: PSSlotDefInstallEmitterTest` (`modules/perc-packages`):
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

`allowedContentTypes[]` names are populated only where the package mapping
proves them (for `perc.nav`: `ContentType-313` → `percNavImage`,
`ContentType-314` → `percNavon`, `ContentType-315` → `percNavTree`).
Association IDs that do not resolve to a packaged content type stay
wire-only — do not guess names.

## 2. Prove byte-identical install output

`Java code: PSSlotDefInstallEmitter` materializes `<name>.slotDef` files at
package-build time (`PSPackageBuilder` staging, before mapping reorganize),
so the deployer path is untouched. The parity bar:

- Every emitted file matches the retired source byte-for-byte (golden copies
  live with the test).
- Every `*.slotDef` key in the untouched mapping has a materialized file.
- Packages that still commit `*.slotDef` are left alone (legacy wins); slots
  missing install identity (guid, finder, relationship) fail the build
  instead of emitting guessed XML.

## 3. Delete the legacy sources and recount

Delete the retired `*.slotDef` files, then recount: zero `*.slotDef` may
remain under `Packages/`. `PSSlotDefInstallEmitterTest` scans the real ship
tree and fails on any leftover.

## Next packages

Standalone slots in other packages follow the same three steps: author
`slots/component-package.json`, prove parity with the emitter test pattern,
delete the legacy files. If a slot cannot be represented (for example an
install quirk with no manifest field), record an explicit retain disposition
on the parent epic instead of converting — the same rule the Page/Widget
mass conversions used.
