# Proposal — `refill-20261228-config-auth-visual-dev`

## Why
Actionable product backlog stood at **10** before refill against an open target of up to **14** FAT vertical-slice GitHub issues. Following the rapid merge of prior refills through `origin/main` (`d395527a3e`), an audit of all five open non-blocked epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), `specs/*/tasks.md`, and `docs/ai-generated/tasks/#000-unified-ui-plan/` identified **14 concrete, unfiled, unblocked, backend-grounded product parity gaps** across `#9029`, `#8977`, `#8960`, and `#1690` (while confirming `#4530` WebUI hygiene is now clean).

## What Changes
File **14** FAT vertical-slice GitHub issues (`#9397`–`#9410`, milestone `8.2`, `p2`, labeled `backlog-refill`, unassigned, unblocked) spanning:
- **Epic `#9029` (3 slices — `#9397`–`#9399`):** Schema-driven editor controls & constraint metadata (`allowedValues`, `allowEmpty`, `minValue`, `maxValue`), read-only discovery for CMS Jetty/Artemis/rewrite/JAAS configs, and read-only discovery for DTS realm/Tomcat-user security files & remaining `system/config/` routing/operational files.
- **Epic `#8977` (3 slices — `#9400`–`#9402`):** Admin per-user account security policy & MFA enforcement cohort management, admin SSO account-link inspection & force-unlink, and admin inspection & revocation of user trusted MFA devices (`#9320` follow-on).
- **Epic `#8960` (4 slices — `#9403`–`#9406`):** `AssemblyHost` `TranslationsPanel` parity, `AssemblyHost` unsaved-changes Review Drawer & per-field/bulk Revert, wiring the remaining 4 `canvasProtocol.ts` message paths (`canvas/inline-commit`, `host/inline-ack`, `canvas/drop-target`, `canvas/drop`), and bidirectional selection/hover sync for `PageStyleOverridesPanel`.
- **Epic `#1690` (4 slices — `#9407`–`#9410`):** Developer Sites edit parity (HTML injection, jQuery overrides, protocol/default doc), Developer Extensions UI parity (`resourceLocations`, `suppliedResources`, `requiredApplications`, `restoreRequestParamsOnError`), Developer Display Formats `properties` editor & `invalidFolderFieldNames` warning, and Display Format Columns `groupingType` & data-type indicators.

## Out of Scope / Non-Changes
- No production source files, test files, or agent rules modified by this refill draft.
- No re-filing of open/in-flight issues or open PRs (`#9330`, `#9375`, `#9390`–`#9395`, etc.), human-gated spec tasks, or `#4530` `@Disabled`/TMX batches already open.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
