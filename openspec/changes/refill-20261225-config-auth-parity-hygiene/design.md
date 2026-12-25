# Design — `refill-20261225-config-auth-parity-hygiene`

## Architectural Principles
1. **Verify against `origin/main` (`6e25f25027`)**: All file paths, line numbers, and key counts reflect `origin/main` directly, not stale local branches.
2. **Reuse existing contracts & primitives**:
   - Config Management slices extend `ConfigurationCatalog.java`, `ConfigurationCatalogAdaptor.java`, `ConfigurationCatalogFileStore.java`, `ConfigurationCatalogResource.java`, `WebUI/src/main/ts/api/configcatalog.ts`, and `ConfigurationCatalogSection.tsx`.
   - Secret handling remains strictly write-only/masked on all read, export, history/diff, and import-preview endpoints.
   - Auth/SSO slices extend `SsoIdpConfigsResource.java`, `PSSsoSamlAuthServlet.java` (reusing `GET /auth/saml/{providerId}/metadata`), `SsoIdpSection.tsx`, and existing `SESSION_VERSION` session invalidation semantics.
   - UI hygiene slices reuse the repository's shared confirmation dialog and `SimpleCatalogTable` component.
3. **Full change-class closure**:
   - REST changes update `rest` resource, adaptor interface, Spring `Test*Adaptor` stub, `sitemanage` impl, Mockito + adaptor tests, and `product-docs/8.2/`.
   - User-visible WebUI changes update Vitest tests, Playwright specs in `modules/perc-qa-automation/`, and `product-docs/8.2/`.
   - i18n changes update `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` across all 21 ship-matrix locales and pin parity via JUnit tests.
4. **Cross-platform paths & SSRF safety**:
   - Any backup/file-store additions use `java.nio.file.Path` APIs (Windows/Linux/macOS safe).
   - Live IdP connectivity tests reuse existing HTTPS / no-redirect / SSRF protections (no arbitrary internal-network fetch).

## Slice Grouping
- **Group A — Configuration Management (`#9029`)**: Slices 1–4.
- **Group B — Enterprise Auth (`#8977`)**: Slices 5–6.
- **Group C — Spec 998 Closeout Prep (`#8960`)**: Slice 7.
- **Group D — Unified UI, Test & i18n Closure (`#4530`)**: Slices 8–12.
