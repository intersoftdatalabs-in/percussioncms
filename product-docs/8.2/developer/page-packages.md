---
id: developer-page-packages
title: Product page packages
description: Native-only install of product page layout packages in Percussion CMS 8.2
version: "8.2"
order: 55
tags: [developer, packages, templates, install]
---

# Product page packages

Percussion CMS 8.2 **product** page layout packages install **natively**. Dual-ship of
root `*.templateDef` files is **retired as the product ship path**.

Operators and integrators who install or rebuild product packages do **not** author or
maintain dual-ship root `*.templateDef` files for those packages.

## What you get on 8.2

Product packages such as `perc.baseTemplates` and `perc.Baseline` are
authored as modern `pages/<id>/component-package.json` plus template
sources (Velocity / assembler). At **package-build** time the CMS stages assembly-template
XML into the `.ppkg` archive (`TemplateDef-N/`) so deployer install is unchanged.

| Package | Native install |
|---------|----------------|
| `perc.baseTemplates` | `package-install.properties` → `page.installMode=native` |
| `perc.Baseline` (system templates) | `page.installMode=native` (stable GUIDs on a **fresh** 8.2 host — see [Design templates](id:admin-design-templates)) |
| File / image leftover binary TemplateDefs | Converted to modern `pages/` with native install |

The `.ppkg` that deployer installs still contains assembly-template XML under
`TemplateDef-N/`. Native install means **package build** is the consumer of modern
`pages/`; it does **not** require deployer to parse `component-package.json` at runtime.

## `page.installMode=native`

Each converted product package sets this at the package root:

```properties
page.installMode=native
```

Native mode:

1. Skips generating dual-ship root `*.templateDef` next to modern `pages/`.
2. Writes archive `TemplateDef-N/<stem>.templateDef` from the modern package (same
   GUID, name, assembler, and body as the former dual-ship emit).

That is the **product** setting for 8.2 page layout packages.

### Optional build overrides

Use these only for one-off or CI builds. They are not required for a normal product
install.

| Knob | Values | Notes |
|------|--------|-------|
| Package-local `page.installMode` | `native` or `dual-ship` | Product packages use `native` |
| JVM `perc.packages.page.installMode` | `native` or `dual-ship` | Overrides the package-local value |
| JVM `perc.packages.dualShip.pageTemplateDefs` | `false`, `0`, or `off` | Forces native when modern pages exist |

Packages that have **not** set `page.installMode` resolve to **native** (policy default
#3949). Dual-ship is explicit opt-in only (`page.installMode=dual-ship` or JVM
`perc.packages.page.installMode`). Package-build **fails closed** if dual-ship is
selected — it does **not** materialize root `*.templateDef`. **Shipped product** page
packages on 8.2 are native-only.

## Assembler selection from the manifest

A manifest-authored page template selects its assembler through the modern Component
Package Manifest path: the short `templates[].assembler` id resolves against the
registered product catalog (`Java code: PSPageXmlTemplateDefEmitter.REGISTERED_ASSEMBLER_PATHS`),
so new page templates never need Widget / Page definition XML.

| Manifest `assembler` id | Resolves to | Use for |
|-------------------------|-------------|---------|
| `velocityAssembler` | `Java/global/percussion/assembly/velocityAssembler` | Power path: macros, loops, Active Assembly |
| `htmlAssembler` | `Java/global/percussion/assembly/htmlAssembler` | HTML-first snippets and pages (`${path}` placeholders) |
| `markdownAssembler` | `Java/global/percussion/assembly/markdownAssembler` | CommonMark → HTML after JEXL bindings |
| `pageAssembler` / `pageVariantAssembler` | `…/pageAssembler` / `…/pageVariantAssembler` | Page and page-variant layouts |
| `legacyAssembler` (alias `xslAssembler`) | `…/legacyAssembler` | XSL migration path (see [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler)) |
| `dispatchAssembler` / `resourceAssembler` / `pageDatabaseAssembler` / `binaryAssembler` | `…/<id>` | Dispatch, resource, database, and binary templates |

Author the short id (for example `"assembler": "htmlAssembler"`); package build stages
the registered extension path into the archive `TemplateDef-N/<stem>.templateDef`
`<assembler>` element. Values that are already full extension paths pass through
unchanged for site-local custom assemblers **on the legacy-upgrade emit path only**
(`PSPageXmlTemplateDefEmitter.emit`, native install, dual-ship materialization), so
customer XML still compiles.

### Template source file convention

The legacy page compiler (`Java code: PSPageXmlCompiler`) stages one template source
file per manifest, and the file extension follows the normalized assembler id:

| Normalized `assembler` | `sourceRef` |
|---|---|
| `htmlAssembler` | `templates/<stem>.html` |
| `markdownAssembler` | `templates/<stem>.md` |
| anything else (page, velocity, legacy, dispatch, resource, database, binary) | `templates/<stem>.vm` |

HTML-first sources keep `${path}` placeholders for JEXL binding results (no Velocity
directives); Markdown sources are CommonMark rendered to HTML after placeholder
substitution. Author new HTML-first pages as `.html` and new Markdown pages as `.md`
so the extension matches the assembler that will render them.

Behind migrated definitions there is **no fallback** (slice 3, #5864): the modern-only
readback (`PSPageXmlManifestReadback`) resolves strictly through the registered catalog
(`PSPageXmlTemplateDefEmitter.resolveRegisteredAssemblerPath`). A blank assembler no
longer defaults to `pageAssembler`, and unregistered ids no longer gain the product
extension prefix — either fails fast naming the manifest id and the registered catalog.
Author a registered id in every modern manifest; the migration dry-run reports
unregistered assemblers as `BLOCKED`.

### Single-template render path

Every render and install path consumes only the **first** `templates[]` entry
(`Java code: PSPageXmlTemplateDefEmitter.emit`, `PSPageXmlManifestReadback`,
`PSPageXmlNativeInstall`). The declared assembler is normalized to one canonical
catalog id before it resolves (`Java code: PSPageXmlTemplateDefEmitter.canonicalAssemblerId`):
surrounding whitespace is trimmed, full extension paths reduce to their leaf, the legacy
`xslAssembler` alias counts as `legacyAssembler`, and matching is case-insensitive — so
`"  XSLAssembler  "` and `"legacyAssembler"` render through the same registered path.

A manifest that declares several `templates[]` variants still renders through the first
entry only; the remaining variants are ignored. The assembler diagnostics panel
(`Java code: PSAssemblerCatalogDiagnostics`) names the render entry per manifest — canonical
id plus resolved path — and lists the ignored sibling variants, so an authoring mistake
shows up as a readable row instead of a silently dropped template. Keep one template per
manifest unless a follow-on variant story consumes the rest.

### Shared-snippet assembly across template variants

When a manifest does declare several `templates[]` variants (page / snippet / shared
holes), the snippet assembly they repeat — common JEXL bindings, common region holes,
common output-format defaults — is computed once instead of copy-pasted per variant
(`Java code: PSPageXmlSharedSnippetDedupe`). Each variant references that single shared
assembly and keeps only its own residuals (variant-specific bindings, extra regions);
expanding shared plus residuals restores the exact original variant, so variant renders
stay byte-identical before and after the dedupe pass.

Authoring rule: put bindings, region holes, and install defaults every variant needs in
the shared set; keep variant-only entries on the variant. When the variants disagree on
the output format (or on an install default such as mime type), there is no shared value —
each variant keeps its own, and nothing is silently unified. Manifest-level slots stay
shared across variants as before; they need no dedupe.

### Ordered JEXL bindings contract

JEXL remains the binding language (ADR-001), and binding **order is part of the
template model**: every pipeline stage — legacy `<assembly-template>` parse
(`Java code: PSPageXmlParser`), manifest compile
(`Java code: PSPageXmlCompiler`), install emit
(`Java code: PSPageXmlTemplateDefEmitter`), and manifest readback
(`Java code: PSPageXmlManifestReadback`) — carries `<binding>` entries through
in document order without sorting. Author bindings in evaluation order and keep
that order stable across edits; a reorder is a model change even when the
variable set is identical.

The conformance rule is checked by
`Java code: PSPageXmlBindingConformance`: one template must have no null
entries, no blank (null/empty/whitespace-only) variable names, and no duplicate
variable names (exact, case-sensitive — JEXL is case-sensitive, so `$Sys.Title`
and `$sys.title` are distinct). Blank entries never survive the pipeline — the
compiler and readback both skip blank variables — while a duplicate variable
name compiles silently with later entries shadowing earlier ones. Blank
*expressions* are fine: the compiler normalizes them to `""` and readback to
`null`. An empty binding list is vacuously conformant.

### Slot `slot_layout` / `slot_styles` contract

Every manifest `slots[]` entry carries two maps (`Java code:
PSComponentPackageManifest.SlotRef`): `layout` for structural hints and
`styles` for presentational tokens. They feed the `$sys.slot.layout` /
`$sys.slot.styles` assembly bindings (ADR-003): region holes become slots at
manifest compile (`Java code: PSPageXmlCompiler`), with CSS class hints from
the region container seeding the maps (`Java code: PSPageXmlParser` —
`perc-vertical` / `perc-horizontal` to `layout.orientation`,
`vspan_N` / `hspan_N` to layout span hints, the full class string to
`styles.rootclass`).

Authoring rules: `layout` keys must come from the known set — the reserved
`schemaVersion` plus `orientation`, `columns`, `maxItems`, `emptyState`,
`wrapperClassPolicy`, and the region-mapper span hints `vspan` / `hspan`. Any
other layout key (including typos such as `orientaton`) is a defect. `styles`
keys stay open — custom `CssPref` names (for example `summaryclass`) are
preserved by the upgrade mapping — but every style *value* must be scalar
(string, number, boolean); nested objects, lists, and nulls are defects. Null
or empty maps are informational only: a slot that lost its layout in the
region mapping is surfaced, not failed. The rule is checked by
`Java code: PSSlotLayoutStylesConformance`, which reports defects in document
order without sorting.

## Assembler-model readback from the manifest

Tooling reads a normalized assembler-model definition back through the modern
manifest path (`Java code: PSPageXmlManifestReadback`) instead of legacy definition
XML: given `pages/<id>/component-package.json` plus its template sources, readback
rebuilds the same definition the legacy `<assembly-template>` parser would produce —
assembler extension path, output format, ordered JEXL bindings, region holes, and the
install defaults (`text/html`, `UTF-8`, `Default`, `Shared`, `Normal`). Binary asset
templates omit mime type and charset, matching install emit.

Readback never touches Widget / Page definition XML. The assembler fallback path is removed
behind migrated definitions (slice 3, #5864): blank or unregistered manifest assembler values
fail fast instead of silently defaulting, so operators see the blocker instead of a wrong
install. Operators do not need to do anything: this is the inspection path package build and
upgrade tooling use to verify a modern package before it is staged into `TemplateDef-N/`.

## Legacy definition-XML migration dry-run report

Upgrade tooling previews a legacy definition-XML migration with
`Java code: PSPageXmlMigrationDryRun` before anything is converted. The dry-run
simulates parse → compile → manifest readback → install-XML parity for every
`*.templateDef` file and renders a per-package status panel — what would change
(would-be manifest id, template type, assembler, slot / binding counts) and what
blocks (parse, compile, validation, or parity reason). **It writes nothing**: compile
results live only in memory and `writeArtifacts` is never called.

| Status | Meaning | Operator action |
|--------|---------|-----------------|
| `READY` | Parses, compiles, validates, and round-trips through the manifest path | Safe to convert with the normal package-build path |
| `BLOCKED` | Migration cannot proceed; the panel names the reason | Fix the named blocker (malformed XML, unknown assembler, parity mismatch), then re-run |

The panel renders as Markdown (`Report.toMarkdown()`, one row per package) for
issue evidence and operator tooling, or plain text (`Report.toText()`) for CLI use.
The assembler fallback path is removed behind migrated definitions (slice 3, #5864):
a legacy definition whose assembler has no registered catalog entry reports `BLOCKED`
with an unregistered-assembler reason — fix by authoring a registered id, then re-run.

## Assembler catalog diagnostics readback

Operators troubleshooting a modern package that will not load get a readable verdict
per template with `Java code: PSAssemblerCatalogDiagnostics` — the companion to the
migration dry-run for the modern-manifest direction. The dry-run reports what blocks
converting legacy XML; this report diagnoses the `component-package.json` files
operators already ship: it reads back the registered assembler catalog and checks
every `templates[]` entry against it. It reads nothing from disk and writes nothing;
callers supply parsed manifests.

| Status | Meaning | Operator action |
|--------|---------|-----------------|
| `OK` | Assembler resolves to a registered product extension path | None; the panel names the resolved path for reference |
| `BLOCKED` | Assembler cannot load on the modern path; the panel names the reason | Apply the panel's `Fix:` hint (author a registered id), then re-run |

Blank assemblers (no `pageAssembler` default behind migrated definitions), unregistered
short ids, and unregistered full extension paths (which pass through only on the
legacy-upgrade emit path) each report `BLOCKED` with a tailored reason and fix hint.
The legacy `xslAssembler` spelling diagnoses `OK` with a note that it is an alias for
`legacyAssembler`. The panel renders as Markdown (`Report.toMarkdown()`, catalog
table plus one row per template) for issue evidence and operator tooling, or plain
text (`Report.toText()`) for CLI use.

## Dual-ship vs dual-run (do not mix them up)

| Concept | Layer | Product 8.2 status |
|---------|-------|--------------------|
| **Dual-ship** page `*.templateDef` | Package **build** | Retired as the product ship path. Product packages use native install. |
| **Dual-run** definition XML shim | **Runtime** selection | **Retired** (#2852): selection is modern-only. Legacy Widget / Page / Gadget XML without a modern package is never loaded — those ids fail with a clear error instead. |

Native page package install is **not** the same as removing the runtime legacy-definition
XML shim (retired via #2852). Unconverted customer XML ids now fail clearly instead of
loading legacy XML. Operators convert customer XML with
[Convert definition XML (dual-run)](id:admin-definition-xml-dual-run). Do **not**
reintroduce a legacy fallback to “keep XML working” — convert the XML instead.

## Related

- [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run)
- [Extensions & packages](id:developer-extensions)
- [Design templates](id:admin-design-templates)
- [Installation Overview](id:install-overview)
- [Upgrade Overview](id:upgrade-overview)
