# Proposal — `refill-20261227-config-auth-visual-debt`

## Context
At audit time (2026-12-27, baseline `origin/main` @ `2fcb886e8e852a044a2f6a9a73ee3e86d19a461f`), the actionable product backlog on `intersoftdatalabs-in/percussioncms` had drained to **8** issues while 10 of the 16 slices from `refill-20261226-config-auth-visual-hygiene` (`#9234`–`#9249`) had already merged or entered active PRs/branches.

A parallel read-only audit of all 5 open non-blocked epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), all 24 `specs/*/tasks.md`, `docs/ai-generated/tasks/#000-unified-ui-plan/`, TMX ship-matrix parity, WebUI unit test coverage, and repo-wide `@Disabled`/`@Ignore` debt identified **16 genuine, non-duplicate FAT vertical slices** suitable for immediate autonomous execution.

## Summary of Proposed Changes (16 Issues: `#9268`–`#9283`)
- **Epic `#9029` (Configuration Catalog — 4 slices):**
  - `#9268`: Fix missing UI category filters (`Assembly`, `Import`, `Licensing`), enforce documented CORS cross-key validation (`allowCredentials=true` with `allowedOrigins=*`), add lower-bound validation for `systemAuditLogRetentionDays`, and externalize the last 2 hardcoded ISO placeholder literals.
  - `#9269`: Add `action` filter (`UPDATE`/`IMPORT`/`ROLLBACK`) and redacted CSV/JSON export endpoint (`/configcatalog/audit/export`) + Admin UI.
  - `#9270`: Read-only discovery for `audit-log.properties`, `perc-auditlog.conf`, `rxlogger.properties`, `objectstore.properties`, `authtypes.properties`, and 4 remaining `config.xml` structural sections.
  - `#9271`: Read-only discovery for DTS `conf/perc/{perc-catalina,perc-security}.properties`, `*-log4j2.xml`, and Tomcat 11 `conf/{catalina.properties,context.xml,log4j2-tomcat.xml,server.xml}`.
- **Epic `#8977` (Enterprise Authentication — 5 slices):**
  - `#9272`: SAML 2.0 `<EncryptedAssertion>` decryption & optional write-only SP encryption keypair + SP metadata `KeyDescriptor use="encryption"`.
  - `#9273`: OIDC Discovery auto-import / refresh Admin endpoint (`POST /sso/idp-configs/{id}/discovery/refresh`) & UI.
  - `#9274`: OIDC `userInfoEndpoint` fallback for missing ID token claims (with `sub` verification).
  - `#9275`: SCIM 2.0 `attributes` / `excludedAttributes` query projection (RFC 7644 §3.9).
  - `#9276`: AuthReadiness SAML IdP certificate expiry & OIDC configuration health checks.
- **Epic `#8960` (Visual Item / Page / Template Editor — 1 slice):**
  - `#9277`: Mount remaining 4 companion `Editor*Panel` components (`EditorDelegationPanel`, `EditorRelatedContentPanel`, `EditorSiteImpactPanel`, `EditorWorkflowHistoryPanel`) in `AssemblyHost.tsx`.
- **Epic `#4530` (Quality, Coverage & `@Disabled` Debt — 6 slices):**
  - `#9278`: Direct Vitest coverage for unreferenced app routes, `loadBootstrap`, `authClient`, `treeModel`, `BlogWizard`, `RecentScopeToggle`, `LocaleFlag` + externalize `InlineStepUpPrompt.tsx:158` placeholder.
  - `#9279`: Adjudicate & restore 20 `@Disabled` tests in `system/src/test` (Batch 1: Design, ObjectStore, Data, HTTP & XSL).
  - `#9280`: Adjudicate & restore 15 `@Disabled` tests in `system/src/test` (Batch 2: Assembly, Content, GUID & Legacy Services).
  - `#9281`: Adjudicate & restore 16 `@Disabled` tests in `projects/sitemanage/src/test` (Batch D: Dashboard, Category, Role, User & Monitor).
  - `#9282`: Adjudicate & restore 12 `@Disabled` tests in `projects/sitemanage/src/test` (Batch E: SiteManage Core, Web Services & DAO).
  - `#9283`: Adjudicate & restore 13 `@Disabled` tests in `modules/CMLight-Main-cactus-tests` (Batch 1: Importer, Publish, Page & Path).

## Non-Goals
- No production source code is modified by this refill draft.
- In-flight PRs (`#9263`, `#9264`, `#9265`, `#9267`), open refill issues (`#9240`–`#9243`, `#9245`, `#9246`, `#9249`), and blocked/human-gated items (`#8985`, `#8975`, `#8971`, `#9252`, `#9225`, `#8486`, `#8487`, `specs/989`, `992`, `997`, `998`) are not duplicated.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
