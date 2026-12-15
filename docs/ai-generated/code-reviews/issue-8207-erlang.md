## Summary

Machine analysis found **3** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
- In-diff: 1 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:730 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 730)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java:310 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateTaskFromPayload` cognitive=24 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:741` -- *Justification*: : help example (issue #8207), not a path join. (via in_source_mkd)

</details>


### LLM review (agy / gemini-pro-orchestrator-neon) — initial

> **Note:** `git diff origin/main...HEAD` is currently empty because `HEAD` matches `origin/main` (`21a664b393`); all 25 changed files are uncommitted in the index/working tree (`DoctorCli.java` also has an unstaged edit). The review below covers `git diff origin/main`.

### `[BLOCK]` Findings

1. **[DoctorCli.java:414-418](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java#L414-L418)** — **CLI exit code and `RESULT:OK`/`RESULT:FAIL` line disagree in apply mode when apply health and re-verify health differ.**
   - `runCheckConsistency` ([DoctorCli.java:368-369](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java#L368-L369)) computes the exit code from `after.isHealthy()` (the post-apply re-verification), whereas `printCheckConsistencyReport` (`:414-418`) prints `RESULT:OK` / `RESULT:FAIL` using `report.isHealthy()` (the apply run).
   - If apply emits `SUCCESS` rows (`report.isHealthy() == true`) while re-verification still reports remaining issues (`reverified.isHealthy() == false`), the CLI exits nonzero (`EXIT_ERROR`) while printing `RESULT:OK STEP:check-consistency` (and vice versa if apply had a `FAILURE`/`WARNING` row while re-verify is clean).
   - **Fix:** Derive both the `RESULT:` status line and the exit code from the same health predicate (e.g., `(reverified != null ? reverified : report).isHealthy()` or `report.isHealthy() && reverified.isHealthy()`), and add a test in [DoctorCliCheckConsistencyTest.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/test/java/com/intsof/percussioncms/doctor/DoctorCliCheckConsistencyTest.java) covering non-clean re-verification after apply.

2. **[ToolsSection.tsx:35-44](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/WebUI/src/main/ts/admin/tools/ToolsSection.tsx#L35-L44)** (and deletion of `ConsistencyChecker.tsx`) — **Two existing Playwright E2E specs are broken by removing `tool-tab-consistency` and `perc-consistency-checker`.**
   - [bug-3195-admin-system-tools.spec.js:127-131](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-qa-automation/frontend/tests/bugs/bug-3195-admin-system-tools.spec.js#L127-L131) clicks `tool-tab-consistency` and asserts `perc-consistency-checker` and `start-check-btn` are visible.
   - [us6-scheduled-tasks.spec.js:57-60](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-qa-automation/frontend/tests/us6-scheduled-tasks.spec.js#L57-L60) clicks `[data-testid='tool-tab-consistency']` and asserts `[data-testid='perc-consistency-checker']` is visible.
   - **Fix:** Update both specs to navigate to the folded `tool-tab-doctor` / `perc-doctor-panel` (or `?tool=consistency` redirect) so the QA suite remains green.

3. **[PSTaskManagementService.java:476-478](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L476-L478)** & **[PSTaskManagementService.java:416-424](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L416-L424)** — **Stale `issueCount` after repair and unsynchronized read of the mutable `job` map.**
   - `newConsistencyJob` (`:550`) populates `job.put("issueCount", report.getIssueCount())`, but `fixConsistencyIssue` (`:476-477`) updates `issues` and `checkedFixes` without updating `issueCount`. A subsequent `GET /consistency/{jobId}` returns `issues: []` alongside a stale `issueCount` (e.g., `1`).
   - `fixConsistencyIssue` mutates the plain `HashMap` `job` under `synchronized (job)`, while `getConsistencyCheckStatus` (`:418-423`) returns the live `job` map without synchronizing or copying it, allowing torn reads or `ConcurrentModificationException` during JSON serialization under concurrent `GET`/`POST`.
   - **Fix:** Set `job.put("issueCount", reverified.getIssueCount())` in `fixConsistencyIssue`, return a snapshot copy taken under `synchronized (job)` in `getConsistencyCheckStatus`, and assert `GET /consistency/{jobId}` after a fix in [PSTaskManagementServiceConsistencyTest.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/test/java/com/percussion/schedule/web/service/impl/PSTaskManagementServiceConsistencyTest.java).

4. **[DoctorApiService.java:189-217](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/api/DoctorApiService.java#L189-L217)** — **Lazy-loaded engine skips `prepare(installRoot)` and sits outside the `try/catch`; apply-phase `FAILURE` rows are dropped.**
   - At `:191`, when `rxFixEngine == null`, `DoctorRxFixEngineLoader.load()` runs outside the `try` block (`:196`) so a missing engine escapes as raw `IllegalStateException` instead of `IOException`, and `engine.prepare(installRoot)` is never called (unlike `DoctorCli.runCheckConsistency:348`).
   - At `:198-209`, when `!dryRun`, `CheckConsistencyReport report` from the apply pass is built and discarded without inspecting it; if an apply module returns `FAILURE` during write (which a read-only re-verify preview may not reproduce), the returned `DoctorCommandView` reports `healthy=true` and `failCount=0`.
   - **Fix:** Move engine loading + `engine.prepare(installRoot)` inside the `try` block (guarded appropriately when `rxFixEngine == null` or always calling `prepare`), and preserve/surface apply-phase `FAILURE` findings when re-verifying.

---

### `[NON-BLOCKING]` Findings

1. **[DoctorConsistencyModules.java:76-87](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorConsistencyModules.java#L76-L87)** — `resolveAvailable` matches engine names case-insensitively but returns the `curated` constant rather than the engine's exact `summary.getFixName()`. Because `PSDoctorRxFixEngine.applySelection` ([PSDoctorRxFixEngine.java:162](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/main/java/com/percussion/doctor/PSDoctorRxFixEngine.java#L162)) uses case-sensitive `Set.contains`, a differently-cased engine name would match `resolveAvailable` and then throw `Unknown RxFix` on `run()`. All 8 current `PSFix*#getOperation()` strings match exact case today, so this is latent.
2. **[product-docs/8.2/admin/index.md:113-114](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/product-docs/8.2/admin/index.md#L113-L114)** — Stray phrase left over from the edit: `"notification-template editing, the consistency the Doctor panel"`. Remove `"the consistency"` at the end of line 113.
3. **[PSTaskManagementService.java:398](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L398)** — `jobId = "check-" + System.currentTimeMillis()` can collide on back-to-back requests in the same millisecond; adding an `AtomicLong` counter or UUID avoids overwriting an existing job.
4. **[WebUI/README.md:179](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/WebUI/README.md#L179)** — Still documents the deleted `ConsistencyChecker` component.



### LLM review (agy / gemini-pro-orchestrator-neon) — re-review r2

Note: `HEAD` is currently at `origin/main` (`21a664b393`) and all 28 changed files are uncommitted in the working tree, so this review inspected `git diff origin/main` (staged + unstaged).

### Verification of Prior `[BLOCK]` Fixes

1. **CLI `RESULT`/exit mismatch** — **Fixed**: `printCheckConsistencyReport` ([DoctorCli.java:416-421](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java#L416-L421)) now derives `RESULT:OK`/`RESULT:FAIL` from `reverified != null ? reverified.isHealthy() : report.isHealthy()`, matching `runCheckConsistency`'s exit code, and is covered by [DoctorCliCheckConsistencyTest.java:117-126](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/test/java/com/intsof/percussioncms/doctor/DoctorCliCheckConsistencyTest.java#L117-L126).
2. **2 Playwright specs referencing removed consistency tab** — **Fixed**: [bug-3195-admin-system-tools.spec.js:127-134](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-qa-automation/frontend/tests/bugs/bug-3195-admin-system-tools.spec.js#L127-L134) and [us6-scheduled-tasks.spec.js:56-61](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-qa-automation/frontend/tests/us6-scheduled-tasks.spec.js#L56-L61) now assert `tool-tab-consistency` has count 0 and open `tool-tab-doctor` / `perc-doctor-panel`. No remaining `WebUI/` or Playwright references expect the deleted tab or `perc-consistency-checker`.
3. **Stale `issueCount` + unsynchronized job reads** — **Fixed**: [PSTaskManagementService.java:480](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L480) updates `issueCount` after re-verification, and `getConsistencyCheckStatus` returns `snapshotJob(job)` ([PSTaskManagementService.java:425](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L425), [552-573](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/main/java/com/percussion/schedule/web/service/impl/PSTaskManagementService.java#L552-L573)) under `synchronized (job)`. Covered by [PSTaskManagementServiceConsistencyTest.java:127-144](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/projects/sitemanage/src/test/java/com/percussion/schedule/web/service/impl/PSTaskManagementServiceConsistencyTest.java#L127-L144).
4. **`DoctorApiService` `prepare` / apply-failure handling** — **Partially fixed**: `engine.prepare(installRoot)` is now called ([DoctorApiService.java:196](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/api/DoctorApiService.java#L196)) and `mergeApplyFailures` was added, but a bug remains in `mergeApplyFailures` and the CLI apply path still drops apply-phase `FAILURE` rows (below).

---

### Remaining In-Diff Findings

- **[BLOCK] [DoctorApiService.java:242-261](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/api/DoctorApiService.java#L242-L261) (`mergeApplyFailures`)**: `surfaced` and `surfacedFix` are declared outside the `for (DoctorRxFixReport report : applied)` loop, and only one `DoctorRxFixReport(surfacedFix, surfaced)` is appended at the end. When two or more modules emit `FAILURE` rows during apply, all failures from earlier modules are misattributed to the last failing module's `fixName` (corrupting `[fixName]` in `Issue.message` and under-counting `implicated` modules in `DoctorCommandView.from`). Move `List<DoctorRxFixResult> surfaced = new ArrayList<>();` inside the per-report loop and add `new DoctorRxFixReport(report.getFixName(), surfaced)` per failing report.
- **[BLOCK] [DoctorCli.java:363-370](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java#L363-L370) (`runCheckConsistency`)**: Unlike `DoctorApiService`, the CLI apply path builds `after` solely from `reverify` without merging apply-phase `FAILURE` rows from `reports`. If an apply module fails with a `FAILURE` row that the follow-up preview does not reproduce (e.g., a write/DB error during apply), the CLI prints `RESULT:OK STEP:check-consistency` and exits `0` (`EXIT_OK`). Share the fixed `mergeApplyFailures(reverify, reports)` helper (e.g., on `CheckConsistencyReport`) so CLI and API both surface apply failures and return non-zero / unhealthy.
- **[NON-BLOCKING] [DoctorConsistencyModules.java:23-27](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorConsistencyModules.java#L23-L27)**: Unused imports `java.util.LinkedHashSet` and `java.util.Set` (while `java.util.Map`/`java.util.LinkedHashMap` are fully qualified on line 78).



### LLM review (agy / gemini-pro-orchestrator-neon) — re-review r3

r3: no actionable regressions

- **(a) [CheckConsistencyReport.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/CheckConsistencyReport.java#L180-L234):** `mergeApplyFailures` extracted into `findingKeys` / `newFailures` / `isNewFailure` / `failureKey` is behavior-preserving — identical null handling (`reverify`, `applied`, `report`, `result`), case-insensitive `"FAILURE"` check, in-place `seen.add(...)` deduplication across both `reverify` and `applied`, and per-module grouping.
- **(b) New `[BLOCK]`s:** None. (Non-blocking nit: [DoctorApiService.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-a/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/api/DoctorApiService.java#L26-L44) has 3 leftover unused imports — `DoctorRxFixResult`, `ArrayList`, `Set` — after moving the merge helper out; also note all changes are currently in the index/working tree rather than committed ahead of `origin/main`.)
