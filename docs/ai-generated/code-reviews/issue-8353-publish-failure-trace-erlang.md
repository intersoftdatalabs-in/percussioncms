# Erlang review — publish failure trace (#8353, #8360)

## Summary

Manual strict review (the `mkd-code-review` CLI and Codex are not installed in
this environment, so the tool pass could not run here — recommend the standard
tool gate on the PR/CI side). Reviewed the full uncommitted diff against
`origin/main`: 5 production files + 4 test files across `projects/sitemanage`
and `system/business` + `system` tests.

## Scope

- `projects/sitemanage/.../data/PSSitePublishJob.java` — Optional getters to plain nullable
- `projects/sitemanage/.../service/impl/PSSitePublishStatusService.java` — 3 call sites
- `projects/sitemanage/.../task/impl/PSAntEditionTask.java` — fail task on Ant copy failure
- `system/business/.../rx/publisher/impl/PSPublishingJob.java` — record task reason, finish guard
- `system/business/.../rx/publisher/impl/PSPublishingJobFailureSupport.java` — 2 helpers
- Tests: `PSSitePublishJobWireTest` (new), `PSAntEditionTaskTest` (new),
  `PSSitePublishStatusServiceJobDetailTest` (converted), `PSPublishingJobFailureTest` (+5)
- Pattern memory checked (`skills/erlang-review/patterns.md`): no existing Optional/DTO-wire
  rule — the "no `Optional` on wire-DTO getters" principle is proposed as a new pattern
  (needs human rule review; not added by this review).

## Recommendation: approve — May commit

## Gate: no `bug` findings. No missing behavioral tests. No non-portable path/file I/O.

### Issues

No `bug` findings. Two non-blocking nits (not gate-relevant):

- `nit` `PSPublishingJob.java` (~1018/~1031): the inner lookup-failure `catch` reuses the
  name `persistError` already used by the enclosing `catch`. Legal (separate scopes),
  slightly confusing; consider `lookupError` in both finish paths.
- `nit` `PSAntEditionTask.AntEditionTaskListener`: `getBuildFailure()` is package-visible on a
  private static class — intentional (outer class reads it); no change needed, noted for the record.

### Correctness notes (checked, all hold)

- DTO: semantics preserved (null == absent); Jackson/JAXB now serialize the properties.
  Verified live on the wire (JSON + XML) and by the new `PSSitePublishJobWireTest`.
- Service call sites are null-safe (`isFailedJobStatus`/`failureReasonForJob` null-guard;
  literal-first `equalsIgnoreCase`).
- Ant listener runs on the calling thread in blocking mode (`perform()` always sets it), so no
  visibility race on the captured failure; `continueOnFailure` flow unchanged.
- Finish guard precedence verified by tests: explicit (cancel/abort) wins, specific task reason
  beats the generic fallback, no duplicate rows.
- Cross-platform path review: no file I/O touched; new tests use `@TempDir`/`Path`; the only
  Windows-style path in tests is assertion message text, not filesystem access.
- No invented APIs; `IPSPublisherService` default methods mocked in tests (interface declares them).
- Change-class completeness: no REST changes needed (no `rest`→`sitemanage` edge; UI already
  consumes these fields); product-docs already describe the intended #8310 behavior, which this
  fix makes true — no doc delta.
- Build evidence: full reactor `mvnw clean install` BUILD SUCCESS (65/65); sitemanage 5230 and
  system 3429 tests green; Vitest 1130 files / 11911 tests green; no new warnings on touched files.
- Live evidence: BadLocal full publish → `Completed with failures` + specific copy reason in
  Status/Logs/history; mid-run cancel → `Cancelled by user.`; busy-edition words intact.

## Merge-resolution addendum (2026-12-17)

While this PR was open, `main` merged parallel fixes for the same issues (#8364 Ant
copy-failure classification, #8365 JAXB wire). The merge of `origin/main` was resolved as
follows; the sections above describe the PR as originally authored and are kept for history.

- `PSAntEditionTask` / `PSAntEditionTaskTest` / `PSSitePublishJobWireTest`: took `main`'s
  versions (strict supersets: root-cause `failureDetail`, XML round-trip coverage), keeping
  this PR's unset-details-off-the-wire assertion in the wire test.
- `PSPublishingJob`: kept `main`'s `persistEndingFailureReason` at both finish sites, with
  its body delegating the precedence decision to this PR's
  `PSPublishingJobFailureSupport.finishFailureMessage`; `recordTaskFailure` delegates the
  write to `recordTaskFailureMessage`; the PR's duplicate recording call in
  `runEditionTasks` was dropped. Net behavior is unchanged (explicit message wins, specific
  recorded reason beats the generic fallback, duplicates skipped).
- Independent Erlang re-review of the resolution: approve, no `[BLOCK]` findings (two
  non-blocking nits fixed in the resolution commit: clean endings skip the recorded-message
  lookup; task-failure persistence failures log at `warn`).
- Re-verification after resolution (standalone, producer-first): `rest` BUILD SUCCESS
  (2213 tests); `system` BUILD SUCCESS (3488 run, 0 failures; `PSPublishingJobFailureTest`
  17/17); `projects/sitemanage` BUILD SUCCESS (5285 run, 0 failures; `PSSitePublishJobWireTest`
  4/4, `PSAntEditionTaskTest` 2/2, `PSSitePublishStatusServiceJobDetailTest` 17/17).
