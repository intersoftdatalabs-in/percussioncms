# OpenSpec Tasks: Backlog Refill — Explorer & Developer Parity (2026-12-18)

Baseline: `origin/main` @ `975eddefda098513e424952c85cdb31b3339473d`

## Epic `#4530` — Content Explorer / WebUI / Design / Home / Widget Builder / Legacy Retirement

- [ ] **Slice 1** ([#8540](https://github.com/intersoftdatalabs-in/percussioncms/issues/8540)): `[4530] Design SPA: CM1 Page Template Lifecycle (Create/Clone, Delete, Site Assignment), HTML Metadata & XML Import`
  - Verify: `cd WebUI && ../mvnw clean install`, H2 Playwright Design page template lifecycle spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 2** ([#8541](https://github.com/intersoftdatalabs-in/percussioncms/issues/8541)): `[4530] Legacy Dojo 0.4.3 / ps.* Runtime Retirement, Dead Minuet Publish JSPs & importTemplate.jsp Reflected XSS Fix`
  - Verify: `cd system && ../mvnw clean install`, `cd WebUI && ../mvnw clean install`
- [ ] **Slice 3** ([#8542](https://github.com/intersoftdatalabs-in/percussioncms/issues/8542)): `[4530] Widget Builder SPA: Full Field & Metadata Editing (Tooltip, Icon, Field Label/Edit/Reorder), Deployed Status & TMX Parity`
  - Verify: `cd modules/perc-i18n && ../../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright Widget Builder spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 4** ([#8543](https://github.com/intersoftdatalabs-in/percussioncms/issues/8543)): `[4530] Home SPA: Search Filters (Workflow/State/Type/Folder), Row Actions (Preview/Copy/Delete) & Create Wizard Recent-vs-All Toggles`
  - Verify: `cd WebUI && ../mvnw clean install`, H2 Playwright Home SPA spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 5** ([#8544](https://github.com/intersoftdatalabs-in/percussioncms/issues/8544)): `[4530] Admin Workflow Editor: Step Publishing Eligibility (contentValidValue), Description & Sort Order Parity (with #8401)`
  - Verify: `cd WebUI && ../mvnw clean install`, H2 Playwright Workflow Admin spec, `scripts/ci-smoke-product-docs.sh`

## Epic `#1690` — Developer Workbench

- [ ] **Slice 6** ([#8545](https://github.com/intersoftdatalabs-in/percussioncms/issues/8545)): `[1690] Developer Content Types: Child Field Set Authoring (Create/Rename/Delete), Display Properties & Local-Field Assignment (CD-03, §6.3.1)`
  - Verify: `cd rest && ../mvnw clean install`, `cd projects/sitemanage && ../../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 7** ([#8546](https://github.com/intersoftdatalabs-in/percussioncms/issues/8546)): `[1690] Developer Shared Fields & System Def: Full Field Properties Parity (Label, Control, Storage Size, Default, MIME, Preview/Clear & FTS Flags) (CD-15, CD-16)`
  - Verify: `cd rest && ../mvnw clean install`, `cd projects/sitemanage && ../../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 8** ([#8547](https://github.com/intersoftdatalabs-in/percussioncms/issues/8547)): `[1690] Developer Templates: Copy/Clone Action & Editable Legacy Variant Properties (assemblyUrl, styleSheet) (AS-03, AS-10, §7.3)`
  - Verify: `cd rest && ../mvnw clean install`, `cd projects/sitemanage && ../../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 9** ([#8548](https://github.com/intersoftdatalabs-in/percussioncms/issues/8548)): `[1690] Developer UI Elements (Display Formats, Searches, Views): Copy/Clone Actions & Display Format Rename (UI-05..UI-07, §3.2, §5.6)`
  - Verify: `cd rest && ../mvnw clean install`, `cd projects/sitemanage && ../../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 10** ([#8549](https://github.com/intersoftdatalabs-in/percussioncms/issues/8549)): `[1690] Admin & Developer Packages: Package Builder — Authoring & Exporting New .ppkg Archives from Design Objects`
  - Verify: `cd deployer && ../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright spec, `scripts/ci-smoke-product-docs.sh`

## Epic `#1690` — Developer Pipelines

- [ ] **Slice 11** ([#8550](https://github.com/intersoftdatalabs-in/percussioncms/issues/8550)): `[1690] Developer Pipelines: External HTTP Datasource & Webhook Host Allow-List (server.properties) + Application Notifier Runtime Delivery (§5.2, §5.11, Scenario P4)`
  - Verify: `cd system && ../mvnw clean install`, `cd rest && ../mvnw clean install`, `cd projects/sitemanage && ../../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 12** ([#8551](https://github.com/intersoftdatalabs-in/percussioncms/issues/8551)): `[1690] Developer Pipelines: SQL Function Catalog & Selector Variable Functions (SEL-07, FN-01) + Custom UDF & Value-System Mapper Arguments (FN-02, FN-03, VAL-07)`
  - Verify: `cd system && ../mvnw clean install`, `cd rest && ../mvnw clean install`, `cd projects/sitemanage && ../../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright spec, `scripts/ci-smoke-product-docs.sh`
- [ ] **Slice 13** ([#8552](https://github.com/intersoftdatalabs-in/percussioncms/issues/8552)): `[1690] Developer Pipelines: Update-Direction Mapping Conditions/Transforms (MAP-03..05), Full Value-System Hook Bindings (HOK-03, CND-03) & Resource Duplicate / Schema Bootstrap (UI-P-06, §4)`
  - Verify: `cd system && ../mvnw clean install`, `cd rest && ../mvnw clean install`, `cd projects/sitemanage && ../../mvnw clean install`, `cd WebUI && ../mvnw clean install`, H2 Playwright spec, `scripts/ci-smoke-product-docs.sh`
