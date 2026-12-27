# Proposal — `refill-20261227-config-auth-canvas-tests`

**Date:** 2026-12-27
**Baseline `origin/main`:** `bdb3a4a0ac` (`fix(sitemanage): discover audit, logger, objectstore, auth and remaining config.xml sections read-only (#9270) (#9306)`)
**Actionable backlog before refill:** 8
**Issues filed:** 16 (`#9314`–`#9329`)

## Problem Statement
The prior refill (`refill-20261227-config-auth-visual-debt`, `#9268`–`#9283`) drained rapidly on `origin/main`: `#9268`, `#9269`, `#9270`, `#9272`, `#9277`, `#9278`, `#9244`, `#9245`, `#9246`, and `#9249` are now merged, leaving only 8 actionable product issues. Re-auditing all 5 open epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), `specs/*/tasks.md`, `#000-unified-ui-plan`, TMX parity, and `@Disabled` test debt against `origin/main` (`bdb3a4a0ac`) surfaced 16 genuine, non-overlapping FAT vertical slices.

## Goals
1. **Epic `#9029` (1 slice, `#9314`):** Close the remaining high-value `system/config` read-only discovery gaps (`Default/rxrepository.properties`, `startupProcessManager.properties`, `config.xml` `<BrowserUISettings>`) and align `ConfigurationCatalog.SECRET_KEY_MARKER` with `ReadOnlyConfigDomains.SECRET_KEY_NAME`.
2. **Epic `#8977` (6 slices, `#9315`–`#9320`):** Close enterprise IdP interop and security policy gaps across SCIM 2.0 PATCH/value-path filters, authoritative SSO role sync (+ OIDC JIT `displayName`), SAML `NameIDPolicy`/`ForceAuthn`/`RequestedAuthnContext`/SP key rollover, OIDC `prompt`/`acr_values`/`max_age` enforcement, WebAuthn attestation/AAGUID policy + metadata UX, and opt-in MFA trusted/remembered devices.
3. **Epic `#8960` (3 slices, `#9321`–`#9323`):** Close the remaining `AssemblyHost` workflow dialog parity gap, implement the missing preview-iframe `postMessage` sender bridge (`canvas/select`, `canvas/hover`), and add accessible drag-and-drop widget reorder inside `PageRegionOverridesPanel`.
4. **Epic `#4530` (6 slices, `#9324`–`#9329`):** Adjudicate and restore the next 86 active `@Disabled` tests across `system/src/test` (Batches 3–4), `projects/sitemanage` (Batches F–G), `modules/extensions-workflow`, and 9 smaller tail modules.

## Non-Goals
- No production source edits in this PR (documentation/OpenSpec refill draft only).
- No duplication of open issues/PRs (`#9271`, `#9273`/PR `#9313`, `#9274`–`#9276`, `#9279`–`#9283`, `#9285`/PR `#9311`, `#9290`, `#9297`, `#9300`, `#9304`, `#9308`–`#9310`, `#9312`).
- No filler issues for human-QA/release-manager gates (`specs/989`, `992`, `997`, `998`, `unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
