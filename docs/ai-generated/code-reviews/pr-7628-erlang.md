# Erlang review — PR #7628 (fix #7620: copyFolder complexity 42 → helpers)

Independent Erlang review of `fix/issue-7620-copyfolder-complexity` against `origin/main`.
Reviewer did not author the change. Erlang persona 0.1.1. Cycle `stonemonkey-20261203T064045Z`.

## Verdict

**LGTM — approve. No BLOCK findings.** Static gate clean, Codex clean (zero
in-diff P0/P1), CI green, focused `clean install` BUILD SUCCESS with
`PSItemServiceCopyTest` 10/10 green.

## Machine gate (mkd-code-review 0.6.0, `--machine-only`, pack `percussion`)

## Summary

Machine analysis found **6** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 5 finding(s); preexisting: 1
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (6)

- `paths.hardcoded_sep` on `PSItemService.java:2268` — preexisting, CMS logical
  folder-path join (`findPaths()` returns '/'-separated logical paths on every
  OS), adjudicated intentional issue #7615 (via in_source_mkd).
- `paths.hardcoded_sep` on `PSItemService.java:2454/2456/2463/2465/2474` — the
  five form-copy suppressions moved verbatim with their lines into
  `renameFormCopyFields`: `<form name="...">` / `<input value="...">` HTML
  attribute quotes and `{"name":"..."}` JSON quotes are Java `\"` escapes, not
  path separators; same #7615 adjudication (via in_source_mkd).

### Codex review

The helper extraction preserves folder validation, recursion, asset copying, unique-name generation, and workflow operations. No actionable regressions were identified; tests were inspected but not executed during this review.

Codex verdict: zero in-diff P0/P1 (recorded 2026-12-03, `codex review --base
origin/main`, model_reasoning_effort=medium). Runtime gap noted by Codex
(tests not executed in its sandbox) is closed by the module-gate evidence
below.

## Reviewer verification (manual, beyond the machine gate)

- **Behavior preservation, line-by-line:** `rejectCopyFolderArgs` keeps the
  three blank checks/messages; `ensureCopyDestinationFolder` keeps
  concat/find-try-create-if-missing and returns `folderPath`;
  `copyFolderEntries` keeps the recurse-vs-clone dispatch;
  `copyFolderAsset` keeps newCopies → checkout → resolve name → sys_title/setName
  → save → assetMap-put → checkin ordering (no added `finally`, same as before);
  `resolveFolderCopyName` mirrors the original form/unique-fallthrough chain.
  The shared `-copy` suffix counter across the unique-field and title loops is
  preserved (single `i`), including the dead `unique_name != null` guard —
  deliberately unchanged, documented in code and covered by the calendar test
  asserting `-2`/`-3`.
- **New-helper complexity:** machine reports zero active issues — no
  complexity/cognitive-complexity rows on any of the 7 new helpers. The #7620
  goal (cognitive 42 → small helpers) holds with no new debt flagged.
- **Tests are behavioral, not token asserts:** 5 new tests exercise the
  extracted paths end-to-end through the public `copyFolder` (guard rejection,
  plain-asset clone + rollback-map record, missing-folder creation, form rename
  + payload retarget, calendar shared-counter naming). Change-class closure is
  complete: private-only refactor, public signature unchanged, no product-docs
  surface, no rest/sitemanage adaptor companions required.
- **Cross-platform:** no new filesystem path joins; touched paths stay on
  `IPSFolderHelper` logical-path APIs. The `//`-comment suppressions are
  invisible to javadoc (verified: no `unknown tag` risk from this diff).

## Build / CI evidence

- `cd projects/sitemanage && ../../mvnw clean install
  -Dtest=PSItemServiceCopyTest -Dsurefire.failIfNoSpecifiedTests=false` →
  **BUILD SUCCESS**, `PSItemServiceCopyTest`: Tests run: 10, Failures: 0,
  Errors: 0, Skipped: 0 (JDK 21).
- PR CI snapshot: CodeQL pass, Analyze (java-kotlin) pass,
  Analyze (javascript-typescript) skipping, signed-commits ubuntu+windows pass.
- Preexisting note (not blocking, not in-diff): standalone `javadoc:jar`
  logs `error: @param name not found` at `SharedFieldsAdaptor.java:910`
  (untouched file); the lifecycle build succeeds regardless
  (`failOnError=false`). No residual filed: file outside the PR diff, nit-class.

## Residuals

None. 0 in-diff bugs; all 6 machine rows are exempted #7615 suppressions;
no complexity rows. `residual_issue_urls: []`.
