---
id: developer-extensions
title: Extensions & packages
description: Java extensions, packages, and deployment units for Percussion CMS 8.2
version: "8.2"
order: 53
tags: [developer, extensions]
---

# Extensions & packages

Percussion CMS is extended through **Java extensions**, **packages** (`.ppkg`), templates/variants,
and related design objects. This page maps where extension code lives, how an
extension is registered and edited at runtime, and how the packages that ship
design objects are assembled.

## Extensions

Built-in and custom extensions live in modules such as:

| Module | Role |
|--------|------|
| `modules/extensions-main` | Core built-in Java and JavaScript extensions that ship with Percussion CMS |
| `modules/extensions-workflow` | Workflow extensions |
| `modules/extensions-nav` | Navigation-feature extensions |
| `modules/extensions-sfp` | Site, relationships, and legacy calendar extensions |
| `modules/extensions-linkback` | Linkback-to-editor extensions for previewed/published content |
| `modules/extensions-default-template` | Default-template lookup by site, content type, and publish context |
| `modules/extensions-serverutils` | Server-side utility extensions |

Extensions implement product extension points (assembly exits, workflow actions,
content converters, item exits, slot finders, and more). For example, the
`perc.nav` slots name their finders as extension paths —
`Java/global/percussion/slotcontentfinder/sys_ManagedNavContentFinder` and
`.../sys_RelationshipContentFinder` (see
[Nav slots manifest authoring](id:developer-nav-slots-manifest)).

New extension code should:

1. Target **JDK 25** APIs used by the 8.2 line.
2. Include unit tests for non-trivial logic.
3. Avoid non-portable path construction (use `java.nio.file.Path` / `Files` — never hardcode `/` or `\` filesystem joins; `/` is correct only for URLs, classpath resources, and zip entries).
4. Ship with package/resources as required so installs receive them.

### Registering and editing extensions at runtime

The Developer **Extensions** catalog is the operator surface for registered
extensions; its screens are documented in
[Developer Extensions](id:admin-developer-extensions). The public REST
surface behind it is:

| Operation | Call | Notes |
|-----------|------|-------|
| List catalog | `GET /services/extensions/catalog` | Includes system and user extensions |
| Read one | `GET /services/extensions/catalog/item?key=<key>` | Catalog key (the extension `fqn`) |
| Register | `POST /services/extensions` | **Admin.** Registers a user extension under `user/`; body is wrapped in the `Extension` root |
| Update | `PUT /services/extensions/catalog/item?key=<key>` | **Admin.** Identity is not renamed |
| Delete | `DELETE /services/extensions/catalog/item?key=<key>` | **Admin.** `204` on success |

A write body carries `extensionName`, optional `handlerName` / `context` /
`category`, `supportedInterfaces`, and optional `initParameters`. JavaScript
handlers use the `JavaScript` handler name with the required `scriptBody`
init parameter; the catalog supports method-map editing and runtime-parameter
rows, and those capabilities have shipped — the SPA therefore reports **no**
remaining extension design gaps. If a write fails with **403**, the caller is
not Admin: the catalog is readable by signed-in Developer users, but register /
update / delete require the Admin role.

## Packages

A **package** is a deployable unit of CMS components (content types, templates, apps, configs)
distributed as a `.ppkg` (zip). Installers and startup packaging deploy packages into the CMS.

Product packages are authored under
`modules/perc-packages/src/main/resources/Packages/<package>/`, each with a
`<package>.mapping.properties` deployer identity file. That mapping is the
stable contract with existing installs: keys such as
`<name>.slotDef=SlotDef-N` and content-type GUIDs must never be remapped when
authoring changes shape. Two modern authoring forms materialize their legacy
install files at package-build time (`PSPackageBuilder` staging) so the
deployer path stays unchanged:

- **Standalone slots** — a `slots/component-package.json` manifest; see
  [Nav slots manifest authoring](id:developer-nav-slots-manifest) for the
  `perc.nav` worked example, byte-parity proof, and conversion checklist.
- **Widget / page definitions** — manifest-native authoring with the emitter
  pattern mirrored from the slot bridge; customer definition XML remains a
  runtime fallback until a package converts (dual-run, below).

**Product page layout packages** (`perc.baseTemplates`, `perc.responsiveTemplates`,
`perc.Baseline`, and converted file/image binary TemplateDefs) install **natively**
(`page.installMode=native`). Dual-ship of root `*.templateDef` files is retired as the
product ship path. See [Product page packages](id:developer-page-packages). Customer
Widget / Page / Gadget **definition XML** is still a runtime fallback (dual-run) until
you convert those packages — see [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run).

`perc.Baseline` system templates (`perc.page`, `perc.pageDatabase`, `perc.pageDispatcher`,
`perc.pageXml`, `perc.sys.resource`, `perc.widget`, `perc.widgetDispatcher`) install with stable
GUIDs `0-4-602`..`0-4-614` on a **fresh** 8.2 instance. Existing databases keep the UUID assigned on
first install; package apply does not rewrite customer template GUIDs. See
[Design templates](id:admin-design-templates).

When changing packaging:

- Keep platform entry points (`.bat` / `.cmd` / `.sh`) in lockstep where operators need them.
- Document install/upgrade impact for operators.
- Prove install-output parity (byte-identical materialized files, every mapping
  key covered, zero legacy leftovers) before deleting any retired source file —
  the nav-slots checklist shows the pattern.
- Manage built packages with [Package Manager](id:admin-package-manager).

### Keep upstream license notices in widget payloads

Widget packages ship third-party JavaScript **and stylesheets** verbatim to
every CMS and on to published sites (for example FullCalendar, Slick,
Superfish, Lightbox, MiniColors, and jQuery UI copies under
`modules/perc-packages/src/main/resources/Packages`). Those files are
invisible to `npm audit` and Dependabot, and MIT-licensed code must keep its
copyright and permission notice. So when you touch a vendored payload file:

- Keep the upstream `/*!` attribution banner at the top of the file — it
  survives minifiers. Do not replace it with a first-party-only header.
- Keep the vendored bytes verbatim; restyle by overriding in site CSS, not
  by hand-editing the copy.
- `WidgetPayloadUpstreamNoticeGuardTest` enforces this: a payload `.js` or
  `.css` that carries identifiable upstream hooks but no upstream notice in
  its header fails the build.

## REST vs extensions

Prefer **public REST + adaptors** for new integration surfaces that clients will call over HTTP.
Prefer **extensions** when you must participate in assembly, workflow, or other in-process CMS
extension points. The extensions catalog above is the worked example of the
split: the extension *registry* is a REST surface, while the extension
*handlers* run in-process inside the CMS.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Register/update/delete returns **403** | Writes require the Admin role | Retry as Admin; reads remain available to signed-in Developer users |
| Write rejected on a bare JSON body | `POST /services/extensions` expects the `Extension` root wrapper | Send `{"Extension": { ... }}`; `PUT` uses `catalog/item?key=` and never renames identity |
| A converted package's slot/widget silently does not install | A committed legacy install file still exists, so the modern emitter stays idle (legacy wins) | Prove parity, delete the retired sources, rebuild — see the nav-slots checklist |
| `WidgetPayloadUpstreamNoticeGuardTest` fails | A vendored payload lost its upstream `/*!` notice header | Restore the upstream banner verbatim; do not edit the vendored bytes |

## Related

- [Developer Extensions](id:admin-developer-extensions)
- [Nav slots manifest authoring](id:developer-nav-slots-manifest)
- [Product page packages](id:developer-page-packages)
- [Convert definition XML (dual-run)](id:admin-definition-xml-dual-run)
- [Package Manager](id:admin-package-manager)
- [REST API](id:developer-rest)
- [Publishing](id:admin-publishing)
