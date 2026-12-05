# Erlang review — PR #7608 (fix for #7582)

- Verdict: **LGTM** (zero in-diff BLOCK findings; merge gated on green checks)
- Erlang: 0.1.1 | Engine: mkd-code-review 0.6.0 (`--machine-only`, no paid fallbacks)
- Scope: `origin/main...ec5ea03751` (PR head) | Date (UTC): 2026-12-03
- Seat: `model:muse-spark-1.3-contributor` (operator:opencode)

## Pre-push local code review

## Summary

Machine analysis found **5** finding(s) (5 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
- In-diff: 1 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (5)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:115` -- *Justification*: : adjudicated intentional (issue #6359, same as #5898/#5910/#5927/#6325/#6358) — CMS repository path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:118` -- *Justification*: : adjudicated intentional (issue #6359, same as #5898/#5910/#5927/#6325/#6358) — CMS repository path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:1085` -- *Justification*: : adjudicated intentional (issue #6359, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:1215` -- *Justification*: : adjudicated intentional (issue #6359, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/recycle/service/impl/PSRecycleServiceRenameTest.java:126` -- *Justification*: : adjudicated intentional (issue #6367, (via in_source_mkd)

</details>

### Independent manual findings (Erlang, this run)

Re-read the full PR diff (`gh pr diff 7608`, 13 files, +696/−36). No
in-diff bugs, no missing behavioral tests, no portability breaks. Three
non-blocking notes (test-file cosmetics only — recorded, not blocking):

- `nit` — `developer-create-wizard-journeys-bcd.spec.js:345,351`:
  `recycleTrialItemViaRest` diagnostics interpolate `coRes.status` /
  `delRes.status` / `forceRes.status` without call parens, while every
  other assertion in the same file uses Playwright's `status()` method.
  Only failure-message text is affected (the gating `expect`s use
  `.ok()`); a future reader debugging a recycle retry will see function
  source instead of a status code. Fix: add `()`.
- `nit` — `developer-create-wizard-journeys-bcd.spec.js:1005-1011`:
  `saveTrialItemTitleViaRestRejects(...)` is called with 5 arguments
  for a 4-parameter function (trailing `ruleItemName` is ignored; the
  function re-reads the pre-value via GET). Harmless — extra JS args
  are dropped — but the stray arg should be removed.
- `suggestion` — Journey C inlines the
  create→checkout→checkin→touch-save sequence instead of calling the
  `createTrialItemViaRest` helper that Journey D uses for the same
  steps. Both paths are asserted green; unification is future cleanup,
  not this slice.

No `bug`, no missing-test, no cross-platform, no closure finding:

- **C1 behavioral tests**: WebUI single-object wrap covered at both
  layers (`searchesApi.test.ts`, `SearchPanel.test.tsx`, 96/96 green
  claimed); sitemanage NPE covered by
  `renameFallsBackToContentIdWhenSysTitleMissing` (10/10 claimed);
  Playwright Journeys C/D are the feature-level behavioral proof.
- **C2 closure**: WebUI fix + Vitest; sitemanage null-guard + unit
  test + full module suite; Playwright spec (the module's tests) +
  module build; product-docs pages for both journeys. No `rest`
  contract change, no new scripts, no shared-context DI change —
  nothing else in the change class is missing.
- **C3 portability**: no OS filesystem joins added; `//Folders/...`
  and `//Sites/...` literals are CMS logical repository paths
  (suppressions cite standing precedent #6359/#6367); URL paths use
  `/` correctly; no line-ending assertions; no new scripts needing
  Windows counterparts.
- **C4 test fakes**: `mockCoreItemNoTitle` uses the exact production
  types (`PSCoreItem`, `PSItemField`); `field.getValue()` returns
  null exactly like the reported production state (not a wrong-type
  substitution). `lenient()` stubs match file convention.
- **C5 WebUI**: spec file + per-spec console/pageerror guards +
  server-log gate narrative + live-proof PNGs all cohere; the 30s
  index-drain pauses explicitly defend the zero-ERROR gate.

### Codex review

(Sanitized via scripts/sanitize-erlang-review.py. Codex ran after the
`mkd-code-review --machine-only` gate was clean; `--machine-only`, no
`--require-llm`; no paid fallbacks.)

Pass history across the turn (same branch, fixed before PR):
- Pass 1 [P1]: bulk `emptyRecycleBinViaRest` could purge unrelated CMS
  content → fixed by targeted `purgeTrialItemViaRest`
  (`DELETE /rest/folders/recycle/{guid}` for the created trial item only).
- Pass 2 [P1]: duplicate `const compliantTitle` (concurrent same-file edit
  collision) → fixed by unifying Journey D to the single restore-first
  flow; verified with `node --check`.
- Pass 3 [P2]: drain poll could report "absent" on a non-JSON body →
  fixed to yield a non-terminal "unknown" so expect.poll retries.
- Pass 4: "No actionable regressions were identified in the diff."
- Pass 5 (final, this diff incl. the Journey D create-before-register
  reorder): "No actionable regressions were identified in the diff.
  Both affected frontend test files passed (96 tests); Maven and
  live-CMS Playwright verification were not run." (Maven full-suite +
  live Playwright evidence held separately in this turn: sitemanage
  4580/0/0/0/125 skipped, B-C-D 3 passed.) No in-diff [P0]/[P1] findings.
  ([P2]/[P3] and pre-existing rows, if any, are recorded, not blocking.)

This-run verification: the Codex subsection above is present in the PR
body and shows **zero in-diff [P0]/[P1]** on the final diff. Dual-model
approval precondition (Erlang LGTM + Codex zero in-diff P0/P1) holds.

### Residuals

Zero qualifying rows: all 5 machine rows are in-source-suppressed
`paths.hardcoded_sep` findings on CMS logical repository paths with
standing adjudication precedent (#6359 family, #6367) — not bugs, not
complexity warnings, no `nit`-only rows filed per rule. No new
`tech-debt` issues filed; nothing evaporated (all rows remain visible
in the suppressed-findings ledger above).

### Build / evidence plausibility (C1–C5 in body)

- modules_built [perc-qa-automation, WebUI, sitemanage] matches the
  13-file diff (4 module groups incl. product-docs + proofs).
- `cd modules/perc-qa-automation && ../../mvnw clean install` →
  BUILD SUCCESS claimed; consistent (no Java tests in module).
- Vitest 96/96 (2 files, incl. new single-object cases) — matches the
  two test files in the diff.
- `cd projects/sitemanage && ../../mvnw clean install` → 4580 tests,
  0 fail, 125 skipped, incl. new `renameFallsBack...` test — matches
  the one-prod-one-test Java change.
- B-C-D surface Playwright 3/3, 1.9m, zero console errors; D-only
  re-run 32.6–32.9s — plausible for the suffixed QA cell path cited.
- Server-log narrative (zero FATAL; ERRORs limited to the asserted
  rule-firing rejection + known benign index-queue residue) is
  internally consistent with the trial design (reject-save asserts
  non-2xx; drain-then-delete ordering).
- Live-proof PNGs present in-diff under
  `docs/ai-generated/proofs/issue-7582-*.png`.

### Verdict

**LGTM.** Zero in-diff BLOCK findings across the machine gate and the
independent manual re-read. Nits above are future polish, not merge
blockers. Merge authorized once checks are green (dual-model approval:
Erlang LGTM + Codex zero in-diff P0/P1 recorded above).
