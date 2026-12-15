## Summary

Machine analysis found **7** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 119 analyzed
- In-diff: 0 finding(s); preexisting: 7
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:363 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 363)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:373 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 373)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: modules/perc-doctor/src/test/java/com/intsof/percussioncms/doctor/PercDoctorPackagingTest.java:157 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 157)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:235 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `parseArgs` cognitive=167 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:63 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `run` cognitive=27 (max 20), cyclomatic=28 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/api/DoctorApiService.java:62 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `execute` cognitive=26 (max 20), cyclomatic=10 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/WorkflowGraphProjector.java:157 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `collect` cognitive=37 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.
`git diff origin/main...HEAD` was empty (`HEAD` `776a0fb4d7` is an ancestor of `origin/main` `684829d3cf`), so this review covers the uncommitted working-tree diff (17 modified files) and untracked files for issue #8192 (pipeline auxiliary-file bundle export/import).

**No `[BLOCK]` findings** (no actionable regressions). Zip-slip and zip-bomb defenses, create-only/atomic staging and rollback, Admin/hidden-app checks, change-class companions (`TestPipelinesAdaptor`, `product-docs/8.2/admin/developer-pipelines.md`, Playwright spec, Erlang suppression adjudication), copyright headers, and behavioral unit tests are all in place.

### Findings

- `[NON-BLOCKING]` [PipelinesAdaptor.java:4268-4280](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261215/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4268-L4280): In `DefaultApplicationBundleIo.readBundleFiles`, the `out.size() + 2 > PipelineBundleZip.MAX_ENTRIES` check runs before `if (target.isDirectory()) continue;`. Production `PSServerXmlObjectStore.getAppRootFileList(requestRoot, false, true)` omits directories, so this is inert today, but moving the cap check below the directory skip avoids falsely rejecting a 499-file bundle if a `BundleObjectStore` implementation ever yields directory entries.
- `[NON-BLOCKING]` [PipelinesAdaptor.java:4269-4288](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261215/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4269-L4288): Exceeding `MAX_ENTRIES`, `MAX_TOTAL_BYTES`, or `MAX_ENTRY_BYTES` during `readBundleFiles` throws `IllegalStateException` (mapped to HTTP 500 by `PipelinesResource.exportBundle`), whereas hitting the same caps in `PipelineBundleZip.buildBundle` throws `IllegalArgumentException` (mapped to HTTP 400 by `PipelinesAdaptor.exportBundle`). Aligning both on a 4xx status would make oversize-export responses consistent.
- `[NON-BLOCKING]` [PipelineBundleIoTest.java:96](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261215/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelineBundleIoTest.java#L96) and [PipelineBundleIoTest.java:143](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261215/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelineBundleIoTest.java#L143): `rxDir.resolve("evil/a.xsl")` and `rxDir.resolve("pw_bundle/sub/deep/file.xsl")` embed `/` inside a single `Path.resolve` argument; Java NIO handles this on Windows, but chained `.resolve(...)` calls match the repo's cross-platform path style.

## Suppression adjudication (issue #8192)

### `// mkd-code-review[paths.hardcoded_sep]` (local analyzer, recorded per AGENTS.md)

Three in-diff markers in
`projects/sitemanage/src/main/java/com/percussion/apibridge/PipelineBundleZip.java`
(all adjudicated intentional under this issue, same FP class as #5898/#5910/#5927/#6525/#6759/#7495/#7496):

- ZIP entry-name construction (`FILES_PREFIX + rel`, `/` separator): ZIP-spec
  archive names per APPNOTE, never a filesystem path join; every entry is
  re-validated through the zip-slip gate on parse and through
  `PSPathInjectionGuard.requireUnderBase` containment on materialization.
- `String.join("/", kept)` normalization: archive-name form; materialization
  re-validates under the app dir.

### `// codeql[java/path-injection]` sink-lines (no ledger rows — deliberate)

New sink-line markers on `Files.*` calls in
`PipelinesAdaptor.DefaultApplicationBundleIo` follow the exact established
pattern of `ApplicationFileAdaptor.resolveUnderAppRoot` /
`resolveAppRootDir` / `deleteRecursively` (same package, same sink shapes,
no ledger rows). Per `suppressions.md` closure contract (C3): rows document
alert *closures* (dismissal URL or rewrite evidence) and "pre-existing
sink-line anchors are tolerated as documentation and are NOT required" —
fabricating rows with invented alert IDs would fail
`scripts/verify-suppressions.py`. Runtime barriers are in place
(zip-slip gate + single-segment root validation + `requireUnderBase`
containment, the modeled CodeQL sanitizer) with unit tests
(`PipelineBundleZipTest`, `PipelineBundleIoTest`). Rows will be added if and
when CodeQL assigns real alert IDs post-merge, per the disposition ladder.
