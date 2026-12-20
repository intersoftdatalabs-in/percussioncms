# Design: Refill Slices (`#8673`–`#8686`)

Each slice follows existing repository patterns on `origin/main` (`444f365a72`) and pairs implementation with companion tests and (where user/operator/integrator-facing) `product-docs/8.2/` updates.

## Parent `#4530` slices

| Issue | Surface | Key pattern / companion |
|---:|---|---|
| `#8673` | `AclResource` REST stubs (`POST /community/filter`, `GET /community`) | Implement via `IAclAdaptor` / `AclAdaptor`, full `rest` + `sitemanage` tests, `product-docs/8.2/` REST notes. |
| `#8674` | `perc.ui.publish.*` (326 missing `en-us` keys) | `CmsUi.tmx` + `PSPublishMessagesTmxParityTest` modeled after `PSAssemblyMessagesTmxParityTest` (PR `#8670`). |
| `#8675` | `perc.ui.design.modern` + `perc.ui.architecture.modern` (212 missing `en-us` keys) | `CmsUi.tmx` + `PSDesignArchitectureMessagesTmxParityTest`. |
| `#8676` | `perc.ui.auth.modern` + `profile.modern` + `home.modern` + `explorer@No actions` (182 missing `en-us` keys) | `CmsUi.tmx` + `PSAuthProfileHomeMessagesTmxParityTest` (update `PSExplorerMessagesTmxParityTest` if needed). |
| `#8677` | `perc.ui.admin.*` + `users` + `workflow*` + `role.view` + `categories` (181 missing `en-us` keys) | `CmsUi.tmx` + `PSAdminWorkflowUsersMessagesTmxParityTest`. |
| `#8678` | Product docs: LDAP Import, Site/Subfolder Copy Wizards, Workflow Admin umbrella, Scheduled Tasks/Admin Tools, `getting-started/index.md` fix | Stable frontmatter `id`s + `scripts/ci-smoke-product-docs.*`. |
| `#8679` | Explorer & Admin QA: fix `explorer-site-create-type-picker.spec.js:222`, retire `bug-2207-empty-recycling.spec.js:241,310`, add Scheduled Tasks/Notifications & LDAP Import Playwright specs | Clean Playwright specs runnable against H2. |
| `#8686` | Unified UI Plan reconciliation & dead JSF/stub cleanup (`tech-debt`) | Updates `unified-ui-plan.md` & `ui-layer-inventory.md`, cleans `cm/WEB-INF/web.xml` commented JSF config, `js/jsf/Utils.js`, `UnavailableGadgetShell.tsx`, `types.ts:356` `TODO`. Excludes `#8077`. |

## Parent `#1690` slices

| Issue | Surface | Key pattern / companion |
|---:|---|---|
| `#8680` | `perc.ui.developer@*` batch A (~625 keys: `$.data.items`–`Could not lock configuration.`) | `DeveloperUi.tmx` + `PSDeveloperMessagesTmxParityTest` XML-aware scanner scaffold. |
| `#8681` | `perc.ui.developer@*` batch B (~626 keys: `Could not lock content type.`–`Locale`) | Extend `PSDeveloperMessagesTmxParityTest` enforced range. |
| `#8682` | `perc.ui.developer@*` batch C (~626 keys: `Locale auto-translations cleared.`–`Search title, id, or text`) | Extend `PSDeveloperMessagesTmxParityTest` enforced range. |
| `#8683` | `perc.ui.developer@*` batch D (~626 keys: `Section`–end) | Lock 100% `en-us` parity in `PSDeveloperMessagesTmxParityTest`. |
| `#8684` | Product docs: Auto Translations, Developer Preferences, Community Visibility Navigator, expanded `widget-builder.md` | Stable frontmatter `id`s + `scripts/ci-smoke-product-docs.*`. |
| `#8685` | Developer QA & dead-key hygiene: Playwright specs for API Keys & Developer Preferences + prune 14 unused `*_GAP_*`/`PLACEHOLDER_*` keys in `developer/messages.ts` | H2 Playwright + `WebUI` unit tests + `tsc`. |

## Batching & XML-awareness note for `#8680`–`#8683`

`DeveloperUi.tmx` contains 2,488 missing keys by XML-aware literal comparison (3,178 WebUI refs vs 690 hits) and ~2,503 by naive regex (due to entity escaping like `&quot;`/`&apos;`/`&lt;`/`&gt;`/`&amp;` and escaped quotes in TS string literals). Implementers should drive each batch from an XML-aware parser inside `PSDeveloperMessagesTmxParityTest` rather than naive regex matching.
