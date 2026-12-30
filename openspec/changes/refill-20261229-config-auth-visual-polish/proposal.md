# Proposal — `refill-20261229-config-auth-visual-polish`

**Date:** 2026-12-29
**Baseline `origin/main`:** `cd875ed2db` (`feat(WebUI): schema-driven chip editor for list config keys (#9483) (#9541)`)
**Actionable product backlog before refill:** 7
**Target refill count:** up to 17 FAT vertical-slice issues
**Filed:** **16** (`#9558`–`#9573`) across `#9029` (5), `#8977` (7), and `#8960` (4).

## Why
All four prior Configuration Catalog slices (`#9480`–`#9483`), two prior Visual Editor slices (`#9487`, `#9488`), and `#9508` (Developer deprecated badge) are already merged on `origin/main`. Auditing the remaining open epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), all 24 `specs/*/tasks.md`, and `#000-unified-ui-plan` uncovered 16 concrete, non-overlapping product, security, parity, and hygiene/accessibility gaps that can be executed immediately as FAT vertical slices without colliding with open issues or PRs.

## Scope Summary
- **Epic `#9029` (5 slices — `#9558`–`#9562`):** Export filter parity (`#9482`) + multi-format CSV/`.properties` export; read-only discovery for Jetty/Tomcat web defaults, IIS connector props, and `sys_macros.xml`; replace the sole remaining native `window.confirm()` on reset; `.properties` round-trip import; modularize `ConfigurationCatalogSection.tsx` (2,869 lines) with Escape/focus-return handling.
- **Epic `#8977` (7 slices — `#9563`–`#9569`):** OIDC Front-Channel Logout; SAML claim-mapping dry-run preview parity; WebAuthn §7.2 `userHandle` constant-time cross-check; AuthReadiness JSON/CSV report export; SSO IdP display ordering; secret-redacted IdP bundle export/import; SCIM token table accessibility.
- **Epic `#8960` (4 slices — `#9570`–`#9573`):** Template Layout Editor region rename; Active Assembly inline rich-text managed page/asset picker & image insertion; Template Layout Editor focus restoration on widget remove/duplicate/move; unlocked-region widget copy/paste parity in `AssemblyHost`.

## Out of Scope / Not Duplicated
- All open issues and PRs (`#9484`, `#9485`, `#9486`, `#9489`/PR `#9543`, `#9473`/PR `#9554`, `#9477`/PR `#9557`, `#9512`, `#9522`/PR `#9552`, `#9325`/PR `#9556`, `#9329`/PR `#9546`, `#9436`/PR `#9550`, `#9533`/PR `#9548`, `#9534`, `#9547`, `#8486`, `#8487`, `#9451`).
- All 8 human-QA gated `specs/*/tasks.md` items and `unified-ui-plan.md:122`.
- Epic `#8960` child bullets `#8961`–`#8970` were verified closed/completed and struck through directly on GitHub issue `#8960`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
