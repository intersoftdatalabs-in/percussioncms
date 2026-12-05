# Erlang review — PR #7656 (issue #7639, parent #2626)

Status: LGTM — independent review (machine-only pre-push + manual diff read).
Reviewer: Erlang (night-issue-prs this-run reviewer, not the implementer).
Date (UTC): 2026-12-03. Base: main. Head: `fix/issue-7639-banner-kind-provenance` (`b93fadd8`).

## Scope

- 8 files: `WebUI/.../TemplateSourceEditor.tsx`, `WebUI/.../legacyTemplate.ts`,
  `WebUI/.../messages.ts`, `WebUI/.../TemplateSourceEditor.test.tsx`,
  `modules/perc-qa-automation/frontend/tests/design-template-legacy-banner.spec.js`,
  `product-docs/8.2/admin/legacy-definition-xml-upgrade-path.md`,
  plus pre-push record `docs/ai-generated/code-reviews/issue-7639-erlang.md`
  and proof PNG `docs/ai-generated/proofs/issue-7639-legacy-kinds-provenance.png`.
- No `blocked` label on the issue or PR (verified live).
- Pre-push machine gate (recorded in PR body): **0 findings, 0 blocking bugs**,
  6 files analyzed, `approve`.
- Recorded Codex review (PR body): one `[P2]` (provenance-label localization,
  `TemplateSourceEditor.tsx:613-615`), no `[P0]`/`[P1]`. Disposition recorded,
  residual #7655 filed by Work — out of scope here, not refiled.

## Gate

| Check | Result |
|---|---|
| In-diff bugs | None found. Render guards (`liveCounts ? … : null`, `liveCounts && liveProvenance ? … : null`) match the existing counts/stale pattern; heuristic fallback untouched and covered by fallback-absence assertions. |
| Behavioral tests for new logic | Present. 2 new Vitest rows (fresh LAST_POLL kinds+provenance; stale ON_DEMAND last-known precedence) + fallback-absence assertions; surface spec asserts kinds/provenance on live detections and absence on heuristic fallback. |
| Non-portable path/file I/O | N/A. TS string interpolation only; no filesystem paths. Playwright proof capture writes to `test-results/` (lint-clean). |
| Change-class closure | Complete for a WebUI render-only slice: Vitest + Playwright + operator runbook (`product-docs/8.2/admin/legacy-definition-xml-upgrade-path.md`). No REST/sitemanage/system surface changed, so no adaptor/test-fake companions owed. `downstream_checked: none` accepted (additive UI strings + render-only rows). |
| Copyright headers | OK. No new source files (edits to existing `.tsx/.ts/.js/.md` + PNG + review record). |
| C1/C2 evidence | Present. `cd WebUI && ../mvnw clean install` BUILD SUCCESS (Java 84/0; Vitest 1063 files / 10765 tests / 0 failures); affected-scope Vitest 41 passed. One transient single-file Vitest failure disclosed, green across 4 subsequent full runs — credible, not a hidden red. Provisioning builds for the QA cell disclosed as not-changed-modules. |
| C5 live proof (Tier L, TS-only UI) | Present and sufficient. Fresh H2 cell via `qa-up --skip-preflight` (preflight refusal was a concurrent seat's additive `rest` SNAPSHOT class — disclosed) + `--then-qa-deploy-webui`; `qa-health` 200 healthy before and after; surface spec 2 passed; zero JS console errors (asserted in-spec); zero `server.log` ERROR/FATAL; proof PNG linked. |
| Suppressions | None in-diff. No unjustified suppression. |

## Findings

No blocking findings. One non-blocking note (already dispositioned, not a residual of this review):

- Codex `[P2]` provenance-label localization (`TemplateSourceEditor.tsx:613-615`):
  only the `Detection: {0}.` wrapper is localizable; `liveProvenance` comes from
  hardcoded English helper labels. Genuine i18n debt but P2 per gates; rekeying the
  helper contract + runbook + specs is out of scope for this slice. Residual #7655
  already filed — reused by reference, no duplicate filed.

## Checks (at review time)

- CodeQL pass; Analyze (javascript-typescript) pass; Analyze (java-kotlin) skipped
  (no Java changed); Detect language changes pass; QA wiring pass;
  product-docs build smoke pass; signed-commits (ubuntu + windows) pass.
  `mergeable: MERGEABLE`, no conflicts. `mergeStateStatus: BLOCKED` reflects the
  missing required review, not a red check.

## Verdict

**LGTM (mergeable).** Dual-model approval holds (Erlang LGTM + recorded Codex zero
in-diff P0/P1). No residuals filed by this review (0 qualifying rows; #7655 reused
by reference). `bugs_found: []`, `residual_issue_urls: []`.
