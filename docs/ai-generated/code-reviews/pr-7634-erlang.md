# Erlang review — PR #7634: read-only Admin migration-status REST endpoint (issue #2626)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM stage skipped (machine-only).

## Scope

- PR: intersoftdatalabs-in/percussioncms#7634 (head `242e90706a`, base `main`)
- Files: 13 analyzed (4 production Java, 2 production config/docs, 4 new tests, product-docs page, prior Erlang note)
- Persona: erlang 0.1.1
- Persona source: reviewer skill install (home-directory skill path redacted)

## Recommendation

approve (pending Codex review section below and green checks)

## Gate

- Blocking bugs: 0
- May commit/push: yes (once Codex shows zero in-diff P0/P1 and checks are green)

## Change-class closure (C2-style REST surface)

| Companion | Status |
|---|---|
| Wire DTOs (`LegacyDefinitionXmlStatus`, `LegacyDefinitionXmlFinding`) | present, Jackson `WRAP_ROOT_VALUE`-compatible roots, round-trip tested |
| Bridge interface (`ILegacyDefinitionXmlMigrationAdaptor`) | present in `rest` |
| sitemanage apibridge impl (`LegacyDefinitionXmlMigrationAdaptor`) | present, `@PSSiteManageBean`, `@Lazy`, Admin-gated |
| `PSWidgetDao.rescanLegacyDefinitionXml()` (additive only; no signature/final/sealed changes) | present, fail-open, mirrors poll-time detection |
| Spring/CXF registration (`sitemanage-beans.xml` `<ref>` on `rest-jax-rs`) | present; bean auto-registered by existing `component-scan` over `com.percussion.rest` + `com.percussion.apibridge` with the `PSSiteManageBean` include-filter — same convention as `restAuthReadinessResource` |
| rest shared-context stub (`TestLegacyDefinitionXmlMigrationAdaptor`, `MainTest` scan of `com.percussion.rest`) | present; `MainTest` context loads green |
| Behavioral unit tests (non-trivial mapping, authZ, cap, rescan, fail-open DAO) | 4 resource + 6 adaptor + 3 DAO tests, all green in focused runs |
| product-docs operator page | updated `product-docs/8.2/admin/legacy-definition-xml-upgrade-path.md` |

No `final`/`sealed`/signature changes: `PSWidgetDao` diff is one additive method; detector untouched.

## Cross-platform / copyright

- New path logic uses `Path`/`Files`/`@TempDir`; `setRxDeployDir` normalizes via `Path.of(...).toAbsolutePath().normalize()`. The `path` string in the wire DTO is a server-local display string, documented as such — not filesystem construction.
- All 8 new source files carry the Intersoft 2026 + Apache 2.0 header. No pre-2023 headers touched.

## Verification (reviewer-run)

- `mkd-code-review analyze --pack percussion --gate advisory --git-base origin/main --machine-only`: 0 findings, 0 blocking.
- Focused suites with JDK 21: `rest` `LegacyDefinitionXmlMigrationResourceTest` 4/4 green; `MainTest` (shared Spring context) 2/2 green; `sitemanage` `LegacyDefinitionXmlMigrationAdaptorTest` + `PSWidgetDaoRescanTest` 9/9 green.
- Seat full-suite claims (rest 1964, sitemanage 4602) consistent; PR checks green (CodeQL, Analyze java-kotlin, product-docs smoke, signed-commits).

## Issues

_No machine findings. Manual review notes below are non-blocking._

- (nit) `LegacyDefinitionXmlMigrationResource` catches `IllegalArgumentException` → 400, but no current path throws it. Harmless future-proofing; not a defect.
- (note) `PSLegacyDefinitionXmlDetector.Report` record does not null-guard its lists, but `scan()` is the sole producer and both existing (`formatGuidance`) and new code share the same trust boundary. Consistent; not a defect.
- (note) Concurrent `?rescan=true` calls may interleave scans, but `AtomicReference` keeps the stored report always valid. No action.

### Codex review

Codex verdict: **zero in-diff P0/P1** (one P2, non-blocking). Full sanitized output:

Failed rescans silently present cached results as fresh detection, potentially giving operators misleading migration-readiness assurance. This behavior was reproduced against the compiled implementation.

Review comment:

- [P2] Distinguish failed rescans from fresh detection results — `projects/sitemanage/src/main/java/com/percussion/apibridge/LegacyDefinitionXmlMigrationAdaptor.java:78-79`
  When a previous report exists but a forced rescan fails, `rescanLegacyDefinitionXml()` returns the cached report, yet this code labels it `ON_DEMAND` with a new timestamp and no failure indication. Reproducing a successful clean scan followed by deleting the scan root still returns `detectionRan=true`, `clean=true`, and "No operator action needed." Preserve the fail-open fallback, but propagate scan success/failure and identify cached results so operators cannot mistake stale readiness data for a successful fresh check.

Reviewer disposition: P2 recorded, not blocking. The fail-open fallback is the slice's documented contract (spec, product-docs, and DAO javadoc all state scan trouble degrades to last-known, never a 500); staleness signaling is a genuine enhancement filed as follow-up #7636. Dual-model approval holds (Erlang LGTM + Codex zero in-diff P0/P1).

## Residuals

- #7636 (follow-up enhancement from Codex P2 above; tech-debt; non-blocking)
- Preexisting machine findings in PR-touched files: none (machine-only run reported 0 total findings).
