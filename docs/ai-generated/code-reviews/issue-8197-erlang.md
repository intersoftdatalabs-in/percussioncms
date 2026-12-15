## Summary

Machine analysis found **7** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 52 analyzed
- In-diff: 1 finding(s); preexisting: 6
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:548 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 548)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:558 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 558)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: modules/perc-doctor/src/test/java/com/intsof/percussioncms/doctor/PercDoctorPackagingTest.java:171 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 171)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:392 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `parseArgs` cognitive=257 (max 20), cyclomatic=30 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:78 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `run` cognitive=30 (max 20), cyclomatic=31 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:311 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `printRxFixReport` cognitive=37 (max 20), cyclomatic=22 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/api/DoctorApiService.java:72 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `execute` cognitive=26 (max 20), cyclomatic=10 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions (`[BLOCK]` findings: 0).

All layers of the change class are complete and consistent across `modules/perc-doctor`, `projects/sitemanage`, `rest`, `WebUI`, `modules/perc-qa-automation`, and `product-docs/8.2/admin/index.md`:
- No dangling references remain to the retired standalone RxFix REST/UI surface (`RxFixResource`, `IRxFixAdaptor`, `RxFixAdaptor`, `RxFixPanel`, `rxFixApi`, `/services/rxfix`), and legacy `?tool=rxfix` deep links normalize to `doctor`.
- Admin authorization fails closed in `DoctorAdaptor.requireAdmin()` (mapped to HTTP 403 in `DoctorResource`), `DoctorApiService.resolveInstallRoot()` never uses client-supplied paths for filesystem I/O, and `PSDoctorRxFixEngine` keeps repository credentials in memory only.
- Cross-platform launchers (`perc-doctor` / `perc-doctor.bat`), H2 relative `file:` normalization, copyright headers (2026 Intersoft Data Labs, Inc.), Spring test stub (`TestDoctorAdaptor`), Jackson root-wrap round trips, unit tests, Playwright spec, and `product-docs/` are all in place.

### Minor observations

- `[NON-BLOCKING]` [DoctorPanel.tsx:106](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2/WebUI/src/main/ts/admin/tools/DoctorPanel.tsx#L106) (and lines [183](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2/WebUI/src/main/ts/admin/tools/DoctorPanel.tsx#L183), [223](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2/WebUI/src/main/ts/admin/tools/DoctorPanel.tsx#L223)): A single shared `error` banner backs both the Diagnostics & Cleanups and Repository Fixes sections. If one initial load fails (e.g., `loadFixes`) and the user then runs a command in the other section, `setError(null)` clears the banner and the failed section falls back to its empty-state copy.
- `[NON-BLOCKING]` [DoctorCli.java:281-301](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java#L281-L301): Passing both `--all` and `--fix <name>` to `rxfix` silently lets `--all` win instead of warning or rejecting the mutually exclusive flags.
