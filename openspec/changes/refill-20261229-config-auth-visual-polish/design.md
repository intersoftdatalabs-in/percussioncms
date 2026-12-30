# Design — `refill-20261229-config-auth-visual-polish`

## Vertical-Slice Architecture
Every filed issue (`#9558`–`#9573`) is scoped as a self-contained FAT vertical slice covering:
1. **Backend / Model / Protocol layer** (REST resource + adaptor or pure TS model helpers) using existing repo conventions, secret masking, DTD-safe XML parsing, portable `Path` APIs, and constant-time comparisons for security checks.
2. **React WebUI layer** reusing shared components (`dialogs.confirm`, `CatalogTable`/`SimpleCatalogTable`, `ContentBrowser`, `captureFocusRestorer`) and localized TMX keys in `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx`.
3. **Verification layer** — targeted JUnit tests (`rest`, `sitemanage`, `system`), Vitest unit tests (`WebUI`), and Playwright E2E specs (`modules/perc-qa-automation/frontend/tests/`).
4. **Product documentation** — updating `product-docs/8.2/admin/` (`configuration-catalog.md`, `authentication-mfa.md`, `design-templates.md`, `active-assembly.md`) for every user-/operator-visible surface.

## Cross-Slice Sequencing Notes
- `#9561` (`.properties` import) complements `#9558` (`.properties` export) for round-trip parity; `#9558` should land first if both are picked in sequence.
- `#9560` (replace `window.confirm` in `ConfigurationCatalogSection.tsx:1402`) and `#9562` (modularize `ConfigurationCatalogSection.tsx`) both touch `ConfigurationCatalogSection.tsx`; run `#9560` before `#9562` to keep diffs small and clean.
- `#9573` (unlocked-region widget copy/paste in `AssemblyHost`) mirrors `#9489` / PR `#9543` (`design/` copy/paste) and can reuse the same clipboard serialization shape once `#9543` merges.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
