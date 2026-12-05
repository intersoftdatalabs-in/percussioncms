# Erlang review — PR #7658 (issue #7496, parent #1690)

Status: BLOCK — independent review (machine-only pre-push + manual diff read).
Reviewer: Erlang (night-issue-prs this-run reviewer, not the implementer).
Date (UTC): 2026-12-03. Base: main. Head: `fix/issue-7496-openapi-publish` (`57332ee7`).

## Scope

- 18 files: REST `IPipelinesAdaptor` + `PipelineOpenApiPublishResult` (new) +
  `PipelinesResource` + `TestPipelinesAdaptor` + `PipelinesResourceTest`;
  sitemanage `PipelinesAdaptor` + `PipelinesAdaptorTest`; WebUI `pipelinesApi.ts`
  + `PipelineDetailPanel.tsx` + `messages.ts` + 2 Vitest files; Playwright
  `developer-pipelines-openapi-publish.spec.js` (new) + `developer-pipelines-openapi-surface.js`;
  `product-docs/8.2/admin/developer-pipelines.md` + `product-docs/8.2/developer/rest.md`;
  plus pre-push record `docs/ai-generated/code-reviews/issue-7496-erlang.md` and
  proof PNG `docs/ai-generated/proofs/7496-openapi-publish.png`.
- No `blocked` label on the issue or PR (verified live).
- Pre-push machine gate (recorded in PR body): 2 findings (2 suppressed),
  **0 in-diff blocking bugs**, preexisting 2. Suppressions adjudicated
  (`paths.hardcoded_sep` file-name FP on `PipelinesAdaptor.java`,
  preexisting URI-path suppression on `PipelinesResource.java`) — accepted, not
  re-litigated.
- Recorded Codex review (PR body): two in-diff `[P2]`s (WRAP_ROOT_VALUE unwrap;
  shared tmp path on concurrent publish) — both mitigated on the branch
  (`unwrapPipelineOpenApiPublishResult` + envelope Vitest; `Files.createTempFile`
  per-request + delete-on-failure). No `[P0]`/`[P1]` recorded. The Codex review
  itself is not the blocker; the red CI gate below is.

## Gate — BLOCKED

| Check | Result |
|---|---|
| CI gate | **RED.** `QA wiring (dry-run / unit / static / list)` FAILURE (run 47220573475): `proof-shot repo lint (issue #7064)` → `no spec writes screenshots into tracked docs/ai-generated/proofs` fails because `developer-pipelines-openapi-publish.spec.js` references the tracked proofs tree. `Analyze (java-kotlin)` / `(javascript-typescript)` were still IN_PROGRESS at review time — even if they pass, the QA-wiring failure must go green first. |
| In-diff convention bug | **B1 (blocking, file:line below).** New spec captures straight into the tracked proofs tree instead of the gitignored `test-results/` tree via `helpers/proof-shot`. Peer specs use `proofScreenshot(page, "<name>.png")`; intentional proof refreshes go through `PERC_REFRESH_PROOFS=1`. |
| Rest of the slice | Sound on manual read and not the reason for the block: admin gate, safe-name + `normalizeFormat` guards, hidden→400 / unknown→404 / non-file-backed→500 mapping, `Path.resolve` + `startsWith` traversal guard, per-request `createTempFile` + move with fallback, portable separators, new DTO carries the Intersoft 2026 header, resource/adaptor tests present (adaptor 159 incl. 7 new publish tests; resource delegate/404/400), Vitest 131 + `tsc --noEmit` clean, product-docs updated on both pages, `TestPipelinesAdaptor` fake updated in the same change (`downstream_checked: none` reasoning accepted). C5 Tier L run is claimed fully green on-cell, but the repo lint failure means the claimed proof path itself is the defect — re-prove after the fix. |

## Findings

- **B1 [bug / BLOCK]:** `modules/perc-qa-automation/frontend/tests/developer-pipelines-openapi-publish.spec.js:3391-3396` —
  `.screenshot({ path: "../../../docs/ai-generated/proofs/7496-openapi-publish.png" })`
  writes into the tracked proofs tree. Repo lint (`tests/unit/proof-shot-paths.test.js`,
  issue #7064) forbids any spec referencing `ai-generated/proofs` in code and fails
  the `QA wiring` check (`specs must capture into test-results/ via helpers/proof-shot
  (PERC_REFRESH_PROOFS=1 for intentional refresh), but these still reference the
  tracked proofs tree in code: developer-pipelines-openapi-publish.spec.js`).
  Fix: `const { proofScreenshot } = require("./helpers/proof-shot");` +
  `await proofScreenshot(page, "7496-openapi-publish.png");`, commit the curated PNG
  refresh via `PERC_REFRESH_PROOFS=1` as an intentional reviewable refresh, re-run
  `npm run test:unit` (proof-shot-paths suite) and the surface filter, then re-prove
  C5. Do not merge while `QA wiring` is red.

## Checks (at review time)

- `QA wiring (dry-run / unit / static / list)`: **FAILURE** (proof-shot lint, above).
- `Analyze (java-kotlin)`, `Analyze (javascript-typescript)`, `product-docs build smoke`:
  pending/in-progress at review time. `H2 qa-up + Playwright (live)`: skipped (path-filtered).
  signed-commits (ubuntu + windows): pass. `mergeable: MERGEABLE` (no conflicts) but
  `mergeStateStatus: BLOCKED` — correctly blocked.

## Verdict

**BLOCK (do not merge).** One in-diff blocking finding (B1); CI red on the same
defect. No approve, no merge. Host to spawn `erlang-fix`; re-review after the fix
+ green `QA wiring`. No tech-debt residuals filed by this review (the 2 machine
rows are documented suppressions, not filable debt; Codex P2s are mitigated
on-branch). `bugs_found: ["B1: proof-shot lint violation, developer-pipelines-openapi-publish.spec.js:3393"]`,
`residual_issue_urls: []`.
# Erlang re-review (retry after erlang-fix) — PR #7658 (issue #7496, parent #1690)

Status: **LGTM** — prior BLOCK (B1) mitigated on-head with evidence. Independent
re-review (machine re-run on current head + manual diff read of the fix delta).
Reviewer: Erlang (night-issue-prs re-reviewer, not the implementer).
Date (UTC): 2026-12-03. Base: main. Head: `fix/issue-7496-openapi-publish`
(`c6057412ae`). Prior reviewed head: `57332ee7` (BLOCK).

## Fix verification (B1)

- `modules/perc-qa-automation/frontend/tests/developer-pipelines-openapi-publish.spec.js`
  on head `c6057412ae`: `const { proofScreenshot } = require("./helpers/proof-shot");`
  (line 40) + `await proofScreenshot(page.locator(...), "7496-openapi-publish.png")`
  (lines 173-176). Zero references to `ai-generated/proofs` in spec code (grep).
- Helper contract (`proof-shot.js`): `proofScreenshot(target, fileName)` accepts
  Page or Locator, captures into gitignored `test-results/`, refreshes the curated
  tree only under `PERC_REFRESH_PROOFS=1`, and always overrides `path` so callers
  cannot bypass the guard. The `.catch(() => null)` tolerance is unchanged.
- Fix-commit delta `57332ee7..c6057412ae`: exactly 1 file, 5+/6- (the screenshot
  hunk). No production code touched. The curated
  `docs/ai-generated/proofs/7496-openapi-publish.png` remains committed as the
  intentional reviewable refresh — allowed; the repo lint only forbids code
  references to the tracked proofs tree.
- CI proof: `QA wiring (dry-run / unit / static / list)` (the gate that was red
  on run 47220573475 for this exact defect) is now **SUCCESS** on the fix head,
  confirming `proof-shot-paths.test.js` passes against the fixed spec.

## Strict gate re-run (current head)

- `mkd-code-review analyze --pack percussion --format markdown --gate advisory
  --machine-only` scoped to the PR diff (`origin/main...origin/fix/issue-7496-openapi-publish`):
  **2 findings (2 suppressed), 0 blocking bugs. Recommendation: approve.**
- In-diff bugs: 0. Behavioral tests: present and unchanged since the BLOCK review
  (adaptor 159 incl. 7 new publish tests; resource delegate/404/400; Vitest 131 +
  `tsc --noEmit` clean per PR-body build evidence). Portable paths: `Path.resolve`
  + `startsWith` traversal guard, per-request `createTempFile` + move; WebUI
  assertions still separator-agnostic (`not.toMatch(/[\\/]/)`). Change-class
  closure: REST DTO + adaptor + resource + fake, sitemanage impl + tests, WebUI
  chrome + Vitest, Playwright surface, both product-docs pages — complete.
  Headers: new DTO carries the Intersoft 2026 header (verified in BLOCK review,
  untouched by fix). C1/C2/C3/C5 evidence: recorded in PR body (FULL module
  suites green; C5 Tier L live pass on-cell).
- Suppressions (accepted, not re-litigated): `paths.hardcoded_sep` on
  `PipelinesAdaptor.java` (publish file names, FP class of #7495/#6759) and on
  `PipelinesResource.java` (URI path per RFC 3986, preexisting).

## Codex review (fresh, current head)

- Ran `codex review --base HEAD~1` (model_reasoning_effort=medium) against a
  scratch base/head context of the exact PR diff (18 files, 937+/3-):
  **"No actionable defects were identified in the supplied diff."** Zero in-diff
  `[P0]`/`[P1]`. (Checkout held review-context files only, so build/test
  execution was out of scope for Codex; build/test evidence is covered by CI +
  the PR-body C5 record.)
- Together with the recorded prior Codex review in the PR body (two in-diff
  `[P2]`s, both mitigated on-branch: `unwrapPipelineOpenApiPublishResult`
  envelope Vitest + per-request `createTempFile`), dual-model approval holds:
  Erlang LGTM + Codex zero in-diff P0/P1.

## Checks (at re-review time)

- `QA wiring (dry-run / unit / static / list)`: **SUCCESS** (was FAILURE at BLOCK).
- `Analyze (java-kotlin)`, `Analyze (javascript-typescript)`: **SUCCESS**.
- `product-docs build smoke`, `signed-commits (ubuntu + windows)`: **SUCCESS**.
- `mergeable: MERGEABLE`, no `blocked` label, no conflicts.

## Residuals

No tech-debt residuals filed: the 2 machine rows are documented in-source
suppressions (intentional FPs with precedent), not filable debt; Codex P2s are
mitigated on-branch. Zero qualifying preexisting/complexity rows in PR-touched
files beyond those suppressions. `residual_issue_urls: []`.

## Review threads

Prior BLOCK was posted as a top-level PR review (COMMENTED, no inline threads);
verified `reviewThreads(first: 30)` is empty, so there is no thread to
`resolveReviewThread`. This re-review outcome is posted as the approving review
referencing the prior BLOCK.

## Verdict

**LGTM (approve + squash-merge authorized).** B1 fixed on-head, static gate clean
(0 in-diff bugs), fresh Codex zero P0/P1, all checks green, no blockers.
`bugs_found: []`, `residual_issue_urls: []`.
