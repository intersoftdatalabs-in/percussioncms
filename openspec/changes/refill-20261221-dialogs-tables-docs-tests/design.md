# Design: Refill `2026-12-21` — Native Dialogs, Tables, REST Docs Parity, QA Depth & Developer Tests

## Baseline

- `origin/main` @ `4c0312d6a2`
- No production source files were modified by this refill draft.

## Slice Architecture & Sequencing

### 1. Native Browser Dialog Elimination (`#8764`–`#8769`)

Pattern to follow: reuse the accessible in-app confirmation modal pattern established by `#8734` (`CatalogConfirmDialog` / shared accessible modal with `role="dialog"`, labeled heading, Enter confirm, Escape cancel, focus return).

- **`#8764` (Explorer A) → `#8765` (Explorer B):** Ship `#8764` first (or together) so `ContentExplorerShell.tsx:2882` supplies the in-app `confirm` and `prompt` handlers before `#8765` removes the 34 browser-global fallbacks in `actionDispatch.ts`. Help → About (`ContentExplorerShell.tsx:4444`) becomes an accessible in-app info modal.
- **`#8766` (Publishing A) & `#8767` (Publishing B):** Partitioned cleanly by directory (`sections/` + `dirtyFormContext.tsx` vs `components/` + `design/`) so the two PRs have minimal merge-conflict surface and share one Publishing confirm/prompt dialog component.
- **`#8768` (Admin & Workflow Admin):** Replaces 6 `confirm`/`window.confirm` calls with in-app confirm dialogs and 4 `alert` calls with inline `role="status"` / `role="alert"` banners, while externalizing `"Task execution triggered successfully."` (`TasksSection.tsx:83`) into `CmsUi.tmx` (`en-us`) + parity test.
- **`#8769` (Editor & Shell Singletons):** Cleans up the remaining 8 `window.confirm` fallbacks in `EditorHost.tsx` plus the 4 singleton sites (`ArchitectureShell.tsx:216`, `AssemblyHost.tsx:1475`, `GoogleSetupWidget.tsx:177`, `WidgetBuilderApp.tsx:209`). `developer/ApplicationFileDetailPanel.tsx:106` is intentionally excluded (already migrated to `CatalogConfirmDialog` in `#8734`).

### 2. Design & Editor Raw Table Migration (`#8770`)

- Targets only the 6 read-only `<table>` instances in `design/` (3) and `editor/` (3) that are not covered by `#8653`, `#8730`, `#8731`, or `#8732`.
- Coordinate shared `SimpleCatalogTable` import path with `#8730` if `#8730` promotes it out of `developer/` first.
- Explicitly leaves diff/editable widget tables (`EditorHost.tsx:9140`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`) untouched.

### 3. Product Docs REST Reference Parity (`#8771`)

- Documents `/i18n/corrections` (`I18nCorrectionsResource.java:43`, `POST /`, permission gate, errors) completely in `product-docs/8.2/developer/rest.md`.
- Adds structured reference entries + `id:` cross-links for the 16 `@Path` resources already mentioned in `admin/*.md` but missing from `rest.md`.
- Preserves frontmatter `id:` stability and verifies with `./scripts/ci-smoke-product-docs.sh`.

### 4. QA Depth (`#8772`)

- Adds dedicated Playwright coverage for `WebUI/src/main/ts/publishing/design/SiteRootBrowser.tsx`.
- Deepens `admin-auth-readiness.spec.js` and `admin-server-console.spec.js` beyond smoke checks to exercise filtering, validation, and error/output paths.

### 5. Developer WebUI Unit Tests (`#8773`–`#8775`)

- Splits all 18 uncovered `.tsx` files in `WebUI/src/main/ts/developer/` into 3 disjoint, non-conflicting PRs:
  - `#8773`: 6 Workflow sections + `WorkflowCatalogTable.tsx` (7 files)
  - `#8774`: `ContentTypeItemExitsSection.tsx` + 4 Rename sections (5 files)
  - `#8775`: 6 remaining utility/table components
- Each suite must verify real behavior (validation, error paths, lock gating, callbacks, empty/populated states) — not render-only smoke checks.

### 6. `MkdGcmCorrectionService` Dead Stub (`#8776`)

- Audits callers (including `I18nCorrectionsResource`) of `MkdGcmCorrectionService.java:76,90`, removes the active `return null; // TODO` and commented-out `GcmClient` block, and wires either the real client (if available) or explicit fail-fast/disabled behavior with JUnit tests.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
