# Pre-push local code review — PR #7567 (issue #7557)

Scope: new `PSLegacyDefinitionXmlDetector` (perc-packages `shim`), new
`PSLegacyDefinitionXmlDetectorTest` (9 tests), `PSWidgetDao` fail-open hook +
`getLastLegacyDetection()` + `PSWidgetDaoLegacyDetectionTest` (3 tests),
product-docs convert/upgrade pages. Base: origin/main.
Persona: Erlang Shen (strict, independent of implementer).

## Static gate

Author evidence: `mkd-code-review --machine-only` 0 findings; Codex [P2]
(full-listing cap) fixed in-branch with `formatFullListing` + regression test;
earlier in-diff `paths.hardcoded_sep` resolved fix-first. Checks: all green.

## Erlang this-run verdict: LGTM

- Detector is portable (`Path`/`Files`, no hardcoded separators), fail-open
  (malformed XML recorded, never thrown), XXE-hardened factory settings match
  the definition-parser precedent; `main()` exit codes sane.
- DAO hook runs only when a poll leaves ids unclassified and an install root
  is known; all I/O trouble degrades to debug log — startup/poll outcome
  unchanged. No new beans, no DI/wiring change, no static shared state beyond
  the test-visible `AtomicReference` (reset in `resetSelectionMetrics`).
- Behavioral tests cover present/absent/malformed/staging-layout/guidance
  content/full-listing-cap/null-and-missing-root; portable (`@TempDir`, NIO).
- Change-class closure complete: detector + DAO hook + both test classes +
  product-docs convert procedure; `rest` producer rebuilt (1944 tests green).
- Copyright header correct (Intersoft 2026, new file).

Findings: none blocking. Non-blocking notes: none (Codex P2 already fixed
in-branch; no residuals filed — single-slice acceptance met).
