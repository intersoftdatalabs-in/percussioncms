# Pre-push local code review — issue #7559 (shim-3 upgrade-path product-docs)

## Static gate (mkd-code-review, machine-only, no Ollama)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Notes

- Docs-only slice: new `product-docs/8.2/admin/legacy-definition-xml-upgrade-path.md`
  (`id: admin-legacy-definition-xml-upgrade-path`, unique in version) plus
  cross-link edits in `upgrade.md`, `definition-xml-dual-run.md`,
  `template-normalization-migration.md`. No Java touched; no Maven module build
  required. Product-docs smoke: `scripts/ci-smoke-product-docs.sh` → OK,
  63 pages built, `8.2/index.html` emitted (id links resolve — the build fails
  on unresolvable `id:` links).
- Every CLI signature and report filename in the new page was peer-reviewed
  against tip behavior: `PSLegacyDefinitionXmlDetector` usage
  (`<installRoot>`), `PSLegacyDefinitionXmlMigrationDryRun` usage
  (`<installRoot> [outputDir]`, `legacy-definition-xml-dry-run.md/.txt`),
  `PSWidgetXmlDualShip` / `PSPageXmlDualShip` (`materialize-modern
  <packageDir>`), `PSPageXmlMigrationDryRun Report#writeTo`
  (`migration-dry-run.md/.txt`), `PSAssemblerCatalogDiagnostics` role, and
  the `Widget definition single-source selection` / `Gadget registry
  single-load selection` INFO lines (sitemanage `PSWidgetDao`, WebUI
  `GadgetRegistry`).

### Codex review

Codex (LLM reviewer, `codex review --base origin/main`, effort medium)
returned 2 in-diff **[P2]** findings, 0 [P0]/[P1] — recorded, not blocking
per the gate (P2/P3 do not block). Both were investigated against tip and
**fixed in the page before push**:

- [P2] Explain how detected Page XML becomes compiler input —
  `legacy-definition-xml-upgrade-path.md:137-140`.
  Verified true on tip: the shim-1 detector scans `rxconfig/Pages/*.xml`
  while `PSPageXmlDualShip.materializeModernPageSources()` reads root-level
  `*.templateDef` via `PSPageXmlPackageCompiler.listTemplateDefs()`
  (shim-2 scans both layouts). Page now instructs staging detected page XML
  as `<packageDir>/<stem>.templateDef` first (same `<assembly-template>`
  XML; `PSPageXmlParser.parse` is content-based, only the package scan globs
  the extension).
- [P2] Provide executable Gadget migration and deployment steps —
  `legacy-definition-xml-upgrade-path.md:142-145`.
  Verified true on tip: `PSGadgetRegistryCompiler` exposes
  `compile(Path, String)` with no CLI `main`, and `GadgetRegistry` loads the
  modern `gadget-catalog.json` from the classpath (not `Packages`/`Modern`
  or `widgetDao.modernPackageRoots`). Page now states the static-API path,
  points compilability proof at the Step-2 dry-run (same compiler in
  memory), gives the classpath-catalog deploy target, and hardens the Step-4
  / Step-5 gadget rows so a green check on the unchanged product catalog
  cannot pass as a converted customer gadget.

Full sanitized Codex output:

The new operator runbook does not provide a working end-to-end migration path for detected Page XML or customer Gadget registries. Its links and Widget instructions do not close those operational gaps.

Full review comments:

- [P2] Explain how detected Page XML becomes compiler input — ~/product-docs/8.2/admin/legacy-definition-xml-upgrade-path.md:137-140
  For Page files discovered in Steps 1–2, this command silently produces no modern packages: the detector scans `rxconfig/Pages/*.xml`, whereas `PSPageXmlDualShip.materializeModernPageSources()` only reads root-level `*.templateDef` files through `PSPageXmlPackageCompiler.listTemplateDefs()`. Document the staging/layout conversion required between those steps, or provide an entry point that accepts the detected files.

- [P2] Provide executable Gadget migration and deployment steps — ~/product-docs/8.2/admin/legacy-definition-xml-upgrade-path.md:142-145
  For customer Gadget findings, the runbook stops at describing the compiler output: neither supplied migration command handles gadgets, and `PSGadgetRegistryCompiler` has no CLI main method. Deployment also needs a Gadget-specific procedure because `GadgetRegistry` reads its fixed classpath catalog, not the `Packages/Modern` tree or `widgetDao.modernPackageRoots`. Add an executable compilation procedure and explain how to deploy the resulting catalog; otherwise the prescribed restart and `MODERN_CATALOG` check can succeed using only the unchanged product catalog while customer gadgets remain unavailable.
