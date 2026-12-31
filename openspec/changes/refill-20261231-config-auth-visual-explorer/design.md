# Design — `refill-20261231-config-auth-visual-explorer`

## Vertical-Slice Architecture
Every filed issue (`#9702`–`#9714`) is scoped as a self-contained FAT vertical slice covering:
1. **Backend / Persistence / Security layer** (`rest`, `projects/sitemanage`, `system/services`) preserving backwards compatibility, Admin RBAC/step-up (`HTTP 428`), audit logging (`PSSystemAuditLogger`), fail-closed guards, and HA/DB durability patterns established by `PSSsoStateStoreDao`.
2. **React WebUI layer** (`WebUI/src/main/ts/`) reusing shared components and utilities (`useAdminDialogs`, `InlineStepUpPrompt`, `viewportPresets`, `pageTemplateLayoutModel`, `DetailList` selection conventions, `ExplorerTree` type-ahead) with new strings externalized to `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx`.
3. **Verification layer** — targeted JUnit tests (`system/services`, `rest`, `projects/sitemanage`), Vitest unit tests (`WebUI`), and Playwright E2E specs (`modules/perc-qa-automation/frontend/tests/`).
4. **Product documentation** — updating `product-docs/8.2/admin/` (`configuration-catalog.md`, `authentication-mfa.md`, `design-templates.md`, `active-assembly.md`, and Content Explorer docs) for every user-/operator-visible surface.

## Cross-Slice Sequencing & Collision Notes
- **`#9702` (file-wide rollback + per-file write lock)**, **`#9703` (selective import row exclusion)**, and **`#9704` (pending-restart cluster inspect/clear)** all touch `ConfigurationCatalogAdaptor.java` / `ConfigurationCatalogSection.tsx`; land open PR `#9697` (`#9656`) first to avoid `ConfigurationCatalogSection.tsx` merge conflicts.
- **`#9705` (SCIM DB-backed persistence)** coordinates with open PR `#9688` (`#9660`, SCIM deprovisioned-user registry visibility/reactivation) in `ScimDeactivationStore.java`.
- **`#9707` (SSO/SCIM step-up enforcement)** touches `ScimProvisioningSection.tsx`; coordinate cleanly with open `#9569` (SCIM token table a11y).
- **`#9708` (SCIM rate limiting)** touches `ScimProvisioningAdaptor.java` independently of `#9705`'s DAO layer, though landing `#9705` or `#9708` sequentially keeps `authenticate()` diffs clean.
- **`#9709` (template usage/impact check)**, **`#9710` (AssemblyCompare viewport + token diff)**, and **`#9711` (PageRegionOverrides column span)** are mutually independent; `#9710` should land cleanly alongside open `#9664` (draft vs. published preset) in `AssemblyCompareHost.tsx`, and `#9709` alongside open `#9663` in `PageTemplateLayoutPanel.tsx`.
- **`#9712` (Explorer list columns persistence + reset)**, **`#9713` (Search/View sort, page-size, select-all)**, and **`#9714` (ActionToolbar type-ahead + shell shortcuts)** are independent; `#9713` and `#9714` touch separate files under `WebUI/src/main/ts/contentExplorer/`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
