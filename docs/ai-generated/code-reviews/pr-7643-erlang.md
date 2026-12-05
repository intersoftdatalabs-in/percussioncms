# Erlang review — PR #7643: Design-UI banner live migration-status counts (issue #7632)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- PR: intersoftdatalabs-in/percussioncms#7643 (head `b3dcf63a3d`, base `main`)
- Fix: issue #7632 (Design-UI banner live migration-status counts); parent #2626
- Files: 11 analyzed (4 production TS/TSX, 3 unit-test files, Playwright spec, product-docs page, prior Erlang note, proof PNG)
- Persona: erlang 0.1.1
- Persona source: reviewer skill install (home-directory skill path redacted)

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Change-class closure (WebUI Design-editor surface)

| Companion | Status |
|---|---|
| Typed REST client (`migrationStatusApi.ts`: WRAP/UNWRAP_ROOT_VALUE envelope + flat-body accept, counts coerced non-negative, flags strict `=== true`) | present, new |
| Path getter (`PATHS.MIGRATION_LEGACY_DEFINITION_XML_STATUS`, same rest-jax-rs CXF server as `TEMPLATES`) | present |
| Banner logic (`toLiveMigrationCounts`: null unless `detectionRan === true`; fail-closed-safe) | present |
| Editor wiring (`TemplateSourceEditor.tsx`: fetch once legacy-backed; every failure → heuristic fallback; session-redirect left to login flow; `cancelled` guard) | present |
| TMX keys (`LEGACY_BANNER_LIVE_COUNTS` / `LEGACY_BANNER_LIVE_CLEAN`, inline `perc.ui.design.modern@default` pattern — no TMX matrix file to update) | present, same pattern as sibling keys |
| Behavioral Vitest (reachable/live, clean, fallback incl. no error banner; unwrap envelope/flat/garbage incl. NaN/negative coercion) | 6 + 3 + 3 = 12 new, 28/28 focused green per seat evidence |
| Playwright companion (live-vs-fallback branch probe with Admin session, proof capture, console-error gate, editor-delete cleanup) | present, extended existing `design-template-legacy-banner.spec.js` |
| product-docs operator page (`product-docs/8.2/admin/design-templates.md`: live counts line + fallback) | present, same change set |

No Java touched; no public/protected signature, `final`/`sealed` changes — TS-only addition, no reverse-dep API change. No shim removal (still M2-gated via #5802/#5808); no endpoint contract change.

## Cross-platform / copyright

- No filesystem path logic in the diff (URL-path getter uses `/`, correct for URL/CXF paths; no `File.separator` concern).
- New files (`migrationStatusApi.ts`, `migrationStatusApi.test.ts`) carry the Intersoft 2026 + Apache 2.0 header. No pre-2023 headers touched.

## C5 — UI live proof (reviewer-checked, Tier F)

- Tier choice F is correct: no warm cell existed on the seat host (`docker ps -a` empty, no local install), so Tier L reuse was impossible; the seat provisioned a fresh H2 cell from this revision (`qa_rebuild_chain` → `perc-devctl.py qa-up --cell-suffix lane-b`, `TEST_CMS_URL=http://127.0.0.1:9993`, pass 85.0s HTTP 200 healthy). The standalone `qa-health` hang is documented with the gates it checks evidenced instead — acceptable, not a block.
- `design-template-legacy-banner.spec.js`: **2 passed** (#7611 no-regression + new #7632 live-vs-fallback; probe returned `detectionRan:true`, `detectionSource:"LAST_POLL"`, `clean:false` with WIDGET findings → banner rendered the live counts line).
- Zero JS console errors (spec `filterConsoleNoise` assertion) and zero `server.log` ERROR/FATAL during the run.
- Proof PNG (`docs/ai-generated/proofs/issue-7632-design-legacy-live-counts.png`) committed in the diff.
- New Playwright test accepts both banner branches by design (probes the live endpoint, asserts the matching branch) — either branch passes; probe payload logged. Correct for cell-dependent reachability.

## Issues

_No machine findings. Manual review notes below are non-blocking._

- (note) `toNonNegativeCount` coerces truthy non-numbers (`Number(true) === 1`); wire counts are server-produced numbers and `unwrapMigrationStatus` is the trust boundary — consistent, not a defect.
- (note) `useEffect` deps `[showLegacyBanner, detail]` refetch when `detail` identity changes and briefly clear live counts via `setMigrationStatus(null)`; `cancelled` guard prevents post-unmount writes. Benign, not a defect.
- (note) Playwright cleanup (editor delete) runs inline, not in `afterEach` — matches the existing test in the same file; a mid-test failure leaves a `qa.legacy.live.*` template behind. Same pre-existing pattern, not a defect.
- (nit) `TemplateSourceEditor.tsx` renders the counts line via chained `.split().join()` on the TMX default; consistent with the codebase's simple placeholder style. Not a defect.

### Codex review

Codex verdict: **zero in-diff P0/P1** (no actionable defects). Full sanitized output:

No actionable defects were identified in the changes relative to the specified merge base. The client matches the server response contract and preserves the heuristic fallback when migration status is unavailable. Tests were not executed because frontend dependencies are absent from this checkout.

Reviewer disposition: recorded Codex review shows zero in-diff P0/P1. Dual-model approval holds (Erlang LGTM + Codex zero in-diff P0/P1) with green checks.

## Residuals

- Preexisting machine findings in PR-touched files: none (machine-only run reported 0 total findings — nothing to dedupe or file).
- Residual issue URLs: none.
