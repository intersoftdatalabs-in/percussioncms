# Erlang review — PR #8148 (cycle stonemonkey-20261213T115536Z)

Verdict: **BLOCK (merge gate only — code-sound)**. Static gate 0 in-diff; agy (gemini-pro-orchestrator-neon) 0 in-diff [BLOCK]. Merge blocked by failing CodeQL gate check + 3 unresolved CodeQL review threads (alerts #2107/#2108/#2109, java/path-injection) — adjudication/dismissal handoff to erlang-fix below. No in-diff code bugs found by Erlang or agy.

## Checks (verified independently)

- CodeQL gate check: **FAIL** (3s) — open alerts 2107/2108/2109 on FileExplorerAdaptor.java:189/257/315.
- Analyze (java-kotlin): SUCCESS; Analyze (javascript-typescript): SUCCESS; product-docs build smoke: SUCCESS; signed-commits: SUCCESS; QA wiring: SUCCESS.
- mergeStateStatus: BLOCKED; 3 review threads unresolved (PRRT_kwDOKZBp3M7Dd1n4, PRRT_kwDOKZBp3M7Dd1oC, PRRT_kwDOKZBp3M7Dd1oM).
- Fixes #8121 acceptance: evidenced in PR body (preview/download, traversal rejection, caps, full rest/sitemanage suites, Vitest, Playwright H2, product-docs). Parent #1690 progress comment verified present (2026-12-13T12:49Z) — not duplicated.

## CodeQL handoff (erlang-fix)

Sinks receive the `toRealPath`-validated `Path` from private `resolveRegularFile()` (FileExplorerAdaptor.java:207-243: normalizeSafeRelativePath + PSPathInjectionGuard per segment + resolveUnderRoot + toRealPath root compare). CodeQL cannot model the private-method barrier; behavioral tests prove traversal/symlink-escape rejection (FileExplorerAdaptorTest.readFile_symlinkEscapeIs400, readFile_parentTraversalIs400WithoutEcho, readFileBytes_oversizedIs413WithoutReading). Per docs/ai-generated/tasks/gh-codeql-alerts/codeql-pr-playbook.md ladder + suppressions.md closure contract (trailing // codeql comments are NOT honored by GitHub code scanning; local model packs are not loaded by the CodeQL Action in GHA): dismiss alerts 2107/2108/2109 as false positive via API with <=280-char reasons citing the jail + test names, add suppressions.md ledger rows, reply inline on the 3 threads (databaseIds 4904128345, 4904128361, 4904128373) and resolveReviewThread each, then re-verify CodeQL check green (python3 scripts/verify-codeql-drained.py --pr-number 8148) and re-request Erlang leftover review. Do not --admin over the failing gate.

## Manual notes (non-blocking)

- Preexisting browse path: listChildren (FileExplorerAdaptor.java:124-145,322-371) resolves without toRealPath — a symlinked directory inside the root lists outside entries names/sizes. Preexisting (not introduced by this diff; new content/download endpoints jail correctly), admin-only. Recorded for follow-up; not blocking this PR.
- agy NON-BLOCKING x3: download-cap TOCTOU (FileExplorerAdaptor.java:182-190), in-root symlink filename mismatch (:165/:197), test formatting nit (FileExplorerResourceTest.java:241).

## Pre-push local code review

## Summary

Machine analysis found **4** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 0 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java:344 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 344)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/apibridge/FileExplorerAdaptorTest.java:169 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 169)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/fileexplorer/FileExplorerResourceTest.java:137 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 137)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/fileexplorer/FileExplorerResourceTest.java:159 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 159)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

### Review Summary (`git diff origin/main...HEAD`)

**No `[BLOCK]` findings / no actionable regressions.**

All focus areas check out against repo `AGENTS.md`:
- **Path jail & symlink/UNC/drive safety:** [FileExplorerAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java#L207-L243) enforces admin first (`403`), rejects unsafe root IDs and traversal/absolute/drive/UNC/NUL/colon paths before filesystem access (`400`, no raw-path echo), resolves both target and root with `toRealPath()` before `isUnderRoot(rootReal, real)`, and returns `null` (`404`) for missing paths, dangling symlinks, and directories.
- **DTO null-safety & wire contract:** [FileExplorerContent.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/rest/src/main/java/com/percussion/rest/fileexplorer/FileExplorerContent.java) uses nullable fields with `@JsonInclude(NON_NULL)`, [FileExplorerResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/rest/src/main/java/com/percussion/rest/fileexplorer/FileExplorerResource.java#L211-L247) guards null bytes/filenames, forces `application/octet-stream`, and sanitizes `Content-Disposition` (including quotes, slashes, CR/LF, and CTL/`0x7F`), and [fileExplorerApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/WebUI/src/main/ts/api/developer/fileExplorerApi.ts#L196-L228) safely unwraps both bare and Jackson-wrapped payloads while preserving empty-string text.
- **Test non-vacuity & change-class closure:** Real behavioral assertions cover traversal/symlink escapes, `413` oversized download (sparse `DOWNLOAD_MAX_BYTES + 1` file + resource pass-through), binary NUL/invalid-UTF-8 guarding, empty-file text preview, UTF-8 boundary truncation, stale in-flight download cancellation, Playwright E2E, `TestFileExplorerAdaptor` stub, and [developer-file-explorer.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/product-docs/8.2/admin/developer-file-explorer.md).
- **Cross-platform paths & headers:** Portable NIO `Path`/`Files` APIs are used throughout; new files carry the 2026 Intersoft Apache 2.0 header.

---

### Findings

1. **`[NON-BLOCKING]`** [FileExplorerAdaptor.java:182-190](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java#L182-L190) — **TOCTOU window on download cap enforcement.** `readFileBytes` checks `Files.size(resolved.file()) > DOWNLOAD_MAX_BYTES` and then calls unbounded `Files.readAllBytes(resolved.file())`. For a concurrently growing file (e.g., an active log), reading via a bounded stream capped at `DOWNLOAD_MAX_BYTES + 1` bytes (throwing `413` if exceeded) would enforce the cap strictly even under concurrent appends.
2. **`[NON-BLOCKING]`** [FileExplorerAdaptor.java:165](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java#L165), [FileExplorerAdaptor.java:197](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java#L197) — **In-root symlink filename mismatch.** Because `resolved.file()` is the `toRealPath()` target, an in-root symlink (e.g., `alias.txt -> readme.txt`) reports `name = "readme.txt"` while `relativePath = "alias.txt"`. Safe (both are inside the allow-listed root), just a minor metadata inconsistency.
3. **`[NON-BLOCKING]`** [FileExplorerResourceTest.java:241](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-8148-stonemonkey-20261213T115536Z/rest/src/test/java/com/percussion/rest/fileexplorer/FileExplorerResourceTest.java#L241) — **Formatting nit:** missing newline after `{` in `downloadFileTraversalIs400WithoutEcho() {    when(...)`.
