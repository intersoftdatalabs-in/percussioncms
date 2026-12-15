# Pre-push local code review — issue #8174

Static gate: `mkd-code-review analyze --pack percussion --format markdown
--gate advisory --git-base origin/main --machine-only` (machine-only; no
Ollama per operator direction; OpenRouter not configured — recorded, not
blocking). LLM review: `agy --mode plan --model gemini-pro-orchestrator-neon`
(read-only). Both reports piped through
`scripts/sanitize-erlang-review.py` before being recorded here.

## Static gate (Erlang machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 12 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict:** no actionable regressions (`0 [BLOCK]`).

### Verification Performed

- Inspected `git diff origin/main...HEAD` across all changed files.
- Verified zero remaining code/build references to deleted files
  (`PlaceholderSection`, `percPubReports.jsp`, `percPubServers.jsp`,
  `template_create.jsp`, `template_layout.jsp`, `template_style.jsp`,
  `install-dojo.xml`).
- Verified `WebUI` TypeScript (`npx tsc --noEmit`) and affected Vitest suites
  (`DashboardActionErrors.test.tsx`, `WelcomeWidget.test.tsx`,
  `CreateWizard.test.tsx` — passing).
- Verified `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` XML
  well-formedness and uniqueness for all 8 newly added `tuid` entries.
- Checked repo `AGENTS.md`, `WebUI/AGENTS.md`, `modules/perc-i18n/AGENTS.md`,
  and `modules/perc-qa-automation/AGENTS.md` gates: 2026 Intersoft Data Labs
  Apache-2.0 headers on all new files, Playwright E2E companion present,
  `product-docs/8.2/getting-started/index.md` updated, no jQuery/bridge
  additions, no rule files modified.

### Review history within this run

Two earlier `agy` rounds each raised real in-diff `[BLOCK]` findings; both
were fixed, covered with regression tests, and re-reviewed to clean:

1. Round 1 — Dashboard failure left the Add/Settings modal open over the
   error banner (fixed: close modal in `catch`; asserted in
   `DashboardActionErrors.test.tsx`); ContentWizard kept the previous site's
   `folderPath` across a failed site switch (fixed: clear folders/folder at
   effect start + `disabled={busy || !site || !folderPath}` +
   PageWizard-parity blocking error on folder-list failure).
2. Round 2 — the site-switch regression test was vacuous (SiteA never loaded
   first; fixed per the prescribed sequence: load SiteA, then fail SiteB and
   assert no stale option/value + disabled submit). Non-blocking follow-ups
   from round 2 applied in the same pass: `withCmsContextPrefix` on the two
   changed Welcome links (+ prefix unit test), popup-blocked retry unit test,
   explicit timeout on the Playwright `not.toHaveURL` assertion.

### Notes (non-blocking, recorded)

- `ContentWizard` `useEffect(..., [loadTypes])` re-fetches if a parent ever
  passes an inline `loadTypes` across re-renders (production uses the
  module-level default; unaffected).
- Preexisting Administration / Server Console links in `WelcomeWidget`
  still omit `withCmsContextPrefix` (out of scope for this diff).
- `MSG.PUBLISH_PLACEHOLDER_SECTION` retained as a cataloged TMX key although
  the component is deleted (harmless; TMX removal out of scope).

### Round 3 (final full-diff re-review — clean)

`agy --mode plan --model gemini-pro-orchestrator-neon` on the final branch:
**0 `[BLOCK]`** (`no actionable regressions`), 4 `[NON-BLOCKING]` notes.
Two were applied in the same pass: settings-failure rollback now guards on
`if (current)` with `previousProps ?? {}` (instead of only
`previousProps !== undefined`), and `issue-8174-erlang.md` itself drops the
C-style license block to match peer reports. The other two (inline
`loadTypes` re-fetch; empty-sites explanation when `fetchSites()` returns
`[]`) match preexisting `PageWizard` behavior and stay documented only.
Erlang machine-only re-run on the final diff: 0 findings, approve.
