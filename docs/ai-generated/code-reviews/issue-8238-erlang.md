## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:626 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 626)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:636 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 636)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

`no actionable regressions`

Reviewed `git diff origin/main...HEAD` (`514e33f619`, 2 files: [DoctorCli.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-b/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java) and [DoctorApiService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-b/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/api/DoctorApiService.java)) against repo `AGENTS.md`:

- **Behavioral equivalence**: Extracted helpers in [DoctorCli.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-b/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java) (`printMissingCommandError`, `warnIgnoredCleanLogsOptions`, `dispatchCommand`, `printCleanReport`, `healthyExitCode`, `printUnknownCommandError`, `countFailedResults`, `isFailureResult`, `printRxFixReports`, `printRxFixReportEntry`, `formatRxFixResult`, `parseToken`, `applyFlagOption`, `requireArgValue`, `parseTailLines`, `parseFixNames`) and deduplication in [DoctorApiService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-b/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/api/DoctorApiService.java#L72-L84) (`execute` delegating to existing `executeCleanReport`) preserve all CLI option parsing, error/warning messages, exit codes, exception handling, and report output.
- **Verification**: Ran `../../mvnw test` in `modules/perc-doctor` — 162 tests run, 0 failures, 0 errors (2 preexisting OS-gated skips in `FixPermissionsCommandTest` and `InstallRootGuardTest`).
- **Gates**: Pure refactor with no user/operator-facing behavior or path I/O changes (`product-docs/` exception applies; copyright headers intact).
