## Summary

Machine analysis found **4** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java:332 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 332)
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

### LLM review (agy / gemini-pro-orchestrator-neon) — round 1 (pre-fix)

Note: `git diff origin/main...HEAD` is currently empty because `HEAD` is at `origin/main` and all 14 modified files plus 3 untracked files (`FileExplorerContent.java`, `FileExplorerDownload.java`, `developer-file-explorer-preview.spec.js`) are uncommitted in the working tree. The findings below cover the full working-tree diff against `origin/main` and those 3 untracked files.

### Findings

1. **`[BLOCK]`** [FileExplorerAdaptor.java:284-299](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java#L284-L299) (and [FileExplorerAdaptor.java:157-162](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java#L157-L162)) — **Empty (0-byte) files are misclassified as binary, and non-truncated invalid UTF-8 files silently drop trailing bytes.**
   - `for (int trim = 0; trim <= 3 && trim < bytes.length; trim++)` never executes when `bytes.length == 0`, so `decodeUtf8BoundaryAware(new byte[0])` returns `null`, causing `readFile()` to return `binary=true, content=null` for an empty text file (making the UI's `FE_PREVIEW_EMPTY_TEXT` state unreachable from the real backend).
   - Trimming up to 3 trailing bytes also runs when the file is **not** truncated (`size <= head.length`), so a small non-UTF-8 file ending in 1–3 invalid bytes (e.g. Latin-1 `"caf\xE9"`) silently drops those bytes and returns `binary=false, truncated=false` instead of falling back to the binary guard.
   - **Fix:** Return `""` immediately when `bytes.length == 0`, only allow boundary trimming (`trim = 1..3`) when the read was truncated at the preview cap, and add unit tests in [FileExplorerAdaptorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/projects/sitemanage/src/test/java/com/percussion/apibridge/FileExplorerAdaptorTest.java) covering both cases.

2. **`[BLOCK]`** [FileExplorerAdaptor.java:223-232](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java#L223-L232) — **Cross-platform path portability defect: `toRealPath()` target is checked against non-real `root.directory()`.**
   - `resolved.toRealPath()` resolves symlinks across the entire path (e.g. `/var/...` → `/private/var/...` or `/tmp` → `/private/tmp` on macOS, or symlinked volumes/junctions on Linux/Windows), while `rootAbs = root.directory().toAbsolutePath().normalize()` does not. `isUnderRoot(rootAbs, real)` will fail with `IllegalArgumentException(INVALID_PATH)` (400) for every valid file whenever the configured root traverses a symlink (including JUnit `@TempDir` on macOS).
   - **Fix:** Resolve `Path rootReal = root.directory().toRealPath()` (returning `null` on `IOException`) and compare `isUnderRoot(rootReal, real)`.

3. **`[BLOCK]`** [FileExplorerPanel.tsx:151-160](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/developer/FileExplorerPanel.tsx#L151-L160) — **Oversized binary files render a bogus `"Preview shows the first 0 bytes of N bytes."` banner.**
   - `FileExplorerAdaptor.readFile()` sets `truncated = size > head.length` even when `binary == true` and `content == null`. `FilePreviewPane` renders both the binary notice and the truncation notice, substituting `previewText.length` (`0`) for `{0}`.
   - **Fix:** Guard the truncation banner with `isTruncated && !isBinary` (and consider computing UTF-8 byte length via `new TextEncoder().encode(previewText).length` rather than UTF-16 `previewText.length` since the message says "bytes").

4. **`[BLOCK]`** [FileExplorerPanel.tsx:432](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/developer/FileExplorerPanel.tsx#L432) — **Clicking a directory row leaves the previous folder's preview pane open.**
   - Every other navigation handler (`back-roots`, `crumb-root`, `crumb-i`, `up`, and the directory button at line 444) calls `setPreviewEntry(null)`, but the directory row `onClick` (`() => setRelPath(e.relativePath)`) omits it, leaving a stale preview pane open when navigating via row click.
   - **Fix:** Clear `setPreviewEntry(null)` in the directory row `onClick` handler as well.

5. **`[NON-BLOCKING]`** [FileExplorerResource.java:57](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/rest/src/main/java/com/percussion/rest/fileexplorer/FileExplorerResource.java#L57) — Unused constant `DOWNLOAD_TOO_LARGE` in `FileExplorerResource` (the 413 response is thrown by `FileExplorerAdaptor`).

6. **`[NON-BLOCKING]`** [FileExplorerResource.java:180](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/rest/src/main/java/com/percussion/rest/fileexplorer/FileExplorerResource.java#L180), [FileExplorerResource.java:213-221](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/rest/src/main/java/com/percussion/rest/fileexplorer/FileExplorerResource.java#L213-L221), and [developer-file-explorer.md:76](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/product-docs/8.2/admin/developer-file-explorer.md#L76) — `@Produces(APPLICATION_OCTET_STREAM)`, `FileExplorerDownload` Javadoc, and product docs say `/download` streams `application/octet-stream`, while `downloadFile()` returns the probed MIME type (`Response.ok(bytes, contentType)`). Either force `application/octet-stream` (also preventing `MediaType.valueOf` errors on exotic OS MIME strings) or add `X-Content-Type-Options: nosniff` and align the docs.

7. **`[NON-BLOCKING]`** [FileExplorerPanel.tsx:138-142](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/developer/FileExplorerPanel.tsx#L138-L142), [FileExplorerPanel.tsx:485-487](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/developer/FileExplorerPanel.tsx#L485-L487) — A download failure writes into `previewError`, replacing the preview and hiding the Download button (slightly out of sync with [developer-file-explorer.md:56](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/product-docs/8.2/admin/developer-file-explorer.md#L56): "with Download available in every state"). A separate `downloadError` state would keep the preview and retry action visible.

8. **`[NON-BLOCKING]`** [developer-file-explorer-preview.spec.js:235-244](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-qa-automation/frontend/tests/developer-file-explorer-preview.spec.js#L235-L244) — `findFileEntry` falls back to one level of subdirectories when a root has no top-level files, but the UI test does not navigate into that subdirectory before looking for `[data-testid="developer-fe-open-file"]`, and checks `openFile.count()` before waiting for `childrenTable` to load. If the first configured root contains only subdirectories at top level, the UI test will time out.

### LLM review (agy / gemini-pro-orchestrator-neon) — round 2 (post-round-1-fixes)

### Code Review (`git diff origin/main` + untracked files)

Overall, the change-class closure is complete (`rest` DTOs/interface/resource/tests/`TestFileExplorerAdaptor`, `sitemanage` adaptor/tests, `WebUI` API/panel/i18n/Vitest, `perc-qa-automation` Playwright spec/helpers, and `product-docs/8.2/admin/developer-file-explorer.md`), new-file copyright headers comply with the 2026 Intersoft Apache 2.0 rule, and filesystem path handling uses portable NIO `Path`/`Files` APIs with symlink-escape protection.

#### Findings

- **[BLOCK]** Missing behavioral unit test for the 64 MiB (`413`) download cap — [FileExplorerAdaptor.java:183-186](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/projects/sitemanage/src/main/java/com/percussion/apibridge/FileExplorerAdaptor.java#L183-L186) / [FileExplorerAdaptorTest.java:377-405](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/projects/sitemanage/src/test/java/com/percussion/apibridge/FileExplorerAdaptorTest.java#L377-L405)
  - `readFileBytes` enforces `DOWNLOAD_MAX_BYTES` with HTTP `413` (`REQUEST_ENTITY_TOO_LARGE`), and the contract is documented in both OpenAPI (`FileExplorerResource.java:199`) and `product-docs`, but no unit test exercises the `413` branch in `FileExplorerAdaptorTest` (or `413` pass-through in `FileExplorerResourceTest`). Add a package-private cap overload/parameter in `FileExplorerAdaptor` and test that an oversized file throws `WebApplicationException` with status `413` without reading the file.

- **[BLOCK]** Stale in-flight download state leaks across preview switches — [FileExplorerPanel.tsx:54-84](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/developer/FileExplorerPanel.tsx#L54-L84) / [FileExplorerPanel.tsx:504-506](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/developer/FileExplorerPanel.tsx#L504-L506)
  - Preview loading uses `previewSeq` to discard stale responses when the user switches or closes files, but `downloadPreviewFile` has no sequence guard and the `previewEntry` effect (`FileExplorerPanel.tsx:269-277`) does not reset `downloading`. If a user starts downloading File A and switches to File B before the request settles, File B's Download button stays disabled and any failure from File A writes its error banner into File B's preview pane. Guard `setDownloading`/`setError` (and optionally the anchor trigger) with the active `previewSeq` (or a dedicated `downloadSeq` reset on preview change).

- **[NON-BLOCKING]** Accidental joined line in `safeClientMessage` — [FileExplorerResource.java:262](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/rest/src/main/java/com/percussion/rest/fileexplorer/FileExplorerResource.java#L262)
  - `static String safeClientMessage(String message) {    if (message == null || message.isBlank()) {` lost its newline during editing.

- **[NON-BLOCKING]** `sanitizeAttachmentName` does not strip DEL (`0x7F`) — [FileExplorerResource.java:236](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/rest/src/main/java/com/percussion/rest/fileexplorer/FileExplorerResource.java#L236)
  - The control-character check covers `c < 0x20` but not `c == 0x7F` (also an HTTP CTL character).

- **[NON-BLOCKING]** Unused import and unawaited `.count()` in Playwright spec — [developer-file-explorer-preview.spec.js:42-44](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-qa-automation/frontend/tests/developer-file-explorer-preview.spec.js#L42-L44), [developer-file-explorer-preview.spec.js:251-260](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-qa-automation/frontend/tests/developer-file-explorer-preview.spec.js#L251-L260)
  - `catalogRowsSelector` is imported and unused.
  - When `file.relativePath` is at root level (`segments.length === 1`), `await openFile.count()` runs before `childrenTable` is confirmed visible, so it can return `0` while loading and silently fall back to `firstFile` instead of targeting `file.relativePath`. Awaiting `childrenTable` before checking `openFile` avoids that race.

## Mitigation record (author, pre-PR)

All in-diff `[BLOCK]` findings from both agy rounds were fixed with regression
tests before PR creation; no BLOCK remains open:

- Round 1 #1 (empty-file misclassification / silent trim): `decodeUtf8BoundaryAware`
  now takes a `truncated` flag — empty window decodes to `""`, boundary trim only
  applies to capped reads. Tests: `decodeUtf8BoundaryAware_emptyIsEmptyText`,
  `decodeUtf8BoundaryAware_nonTruncatedInvalidIsNotTrimmed`, `readFile_emptyFileIsEmptyText`.
- Round 1 #2 (`toRealPath` vs non-real root): `resolveRegularFile` resolves the
  root with `toRealPath()` (missing root → null/404) and compares real-vs-real.
- Round 1 #3 (binary truncation banner): banner renders only when
  `truncated && !binary`, byte count via `TextEncoder`. Test:
  `hides the truncation banner for oversized binary files`.
- Round 1 #4 (directory row leaves preview): directory row `onClick` now clears
  `previewEntry` like every other navigation handler. Test:
  `closes the preview when navigating into a directory row`.
- Round 2 #1 (untested 413 cap): `readFileBytes_oversizedIs413WithoutReading`
  (sparse 64 MiB+1 file, no full write) + resource-level
  `downloadFileOversizedPassesThrough413`.
- Round 2 #2 (stale download state): `downloadPreviewFile` takes an
  `isCurrent()` seq guard; the preview effect resets `downloading` on entry
  change. Test: `discards a stale in-flight download when the preview switches`.
- Round 1 NB #5/#6, round 2 NB (joined line, DEL sanitization, spec
  import/ordering): all applied. Round 1 NB #7 (separate `downloadError`) applied
  with test. Static gate re-run after all fixes: 0 in-diff, approve.
