# Pre-push local code review — issue #8406

## Erlang static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **9** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
- In-diff: 5 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineBinaryAdapterTest.java:79 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 79)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineBinaryAdapterTest.java:81 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 81)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:4014 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveBinaryResource` cognitive=30 (max 15), cyclomatic=30 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:5766 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateApplicationMetadata` cognitive=17 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:5906 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `importNativeIr` cognitive=23 (max 15), cyclomatic=23 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: rest/src/main/java/com/percussion/rest/pipelines/PipelineBinaryResource.java:152 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `requireWriteFields` cognitive=14 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1528` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2294` -- *Justification*: : adjudicated intentional (BIN-03, same (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2308` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>


Notes: LLM stage skipped (machine_only_mode, no local Ollama per operator
direction); the independent LLM review below (agy) covers that stage.
In-diff findings are cognitive-complexity suggestions only (0 blocking).

### LLM review (agy / gemini-pro-orchestrator-neon) — round 1

5 [BLOCK] findings (query-param forwarding for BIN-02, SQL-binding precedence,
promote NPE, importNativeIr rollback on RuntimeException, bounded Blob read)
— all fixed same-turn with behavioral tests. Full round-1 text:

Note: `git diff origin/main...HEAD` is empty because all 22 modified files and 3 untracked files are currently uncommitted in the working tree; the review below covers the full working-tree diff against `origin/main` (including the 3 untracked files).

### `[BLOCK]` Findings

1. **`[BLOCK]` [PipelinesResource.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java#L1351-L1355) & [PipelinesAdaptor.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4711-L4728) — `GET …/binary` drops query parameters, making BIN-02 SQL BLOB streaming unreachable over HTTP**
   `PipelinesResource.getBinary` does not forward `uriInfo.getQueryParameters()` to the adaptor, and `PipelinesAdaptor.retrieveBinary` always passes `PipelineExecuteRequest.empty()` into `runtimeSupplier.get().retrieveBinary(safeApp, safeResource, req)`. Because `PSPipelineRuntimeService.retrieveSqlBlob` requires `req.getParams().get(keyParam)` ([PSPipelineRuntimeService.java:373-376](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L373-L376)), every HTTP `GET /services/pipelines/{app}/resources/{resource}/binary` against a SQL-BLOB-bound resource fails unconditionally with `Binary SQL key parameter not found: <keyParam>`, breaking the documented contract in [developer-pipelines.md:1075](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/developer-pipelines.md#L1075). Forward query parameters into `PipelineExecuteRequest` and add an HTTP/adaptor behavioral test for SQL BLOB retrieval with a key param.

2. **`[BLOCK]` [PSPipelineRuntimeService.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L352-L360) — SQL BLOB binding is silently ignored whenever `path` is non-blank**
   `retrieveBinaryPayload` checks `binary != null && binary.hasSqlBinding() && (binary.getPath() == null || binary.getPath().isBlank())`. Because `PipelineDetailPanel` pre-fills `binaryPath` with `"pipeline-binary-fixture"` ([PipelineDetailPanel.tsx:1689](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L1689)) and [developer-pipelines.md:819-821](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/developer-pipelines.md#L819-L821) states *"optionally clear **Fixture path**, and save. Retrieve then streams the bound BLOB column"*, saving a SQL BLOB binding without manually clearing `Fixture path` silently serves the fixture bytes instead of the SQL BLOB. Either give `binary.hasSqlBinding()` precedence over `path`, or reject saving both simultaneously.

3. **`[BLOCK]` [PipelinesAdaptor.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L5872-L5874) — Guaranteed `NullPointerException` when `doc.getApp()` is `null` in `promoteToNativeIr`**
   ```java
   if (doc.getApp() == null || StringUtils.isBlank(doc.getApp().getName())) {
     doc.getApp().setName(resolved.name);
   }
   ```
   If `doc.getApp()` is `null`, the body immediately dereferences it (contrast `syncNativeIrMetadata` at lines 5825–5827 which initializes `doc.setApp(new PipelineAppMeta())` first).

4. **`[BLOCK]` [PipelinesAdaptor.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L5956-L5963) — `importNativeIr` leaks the classic application shell on unchecked `ir.save(doc)` failure**
   The `try/catch` around `ir.save(doc)` only catches `PSPipelineIrException`. If `ir.save(doc)` throws a `RuntimeException`, `rollbackPartialImport(name, tok)` is skipped, leaving an orphaned classic application shell that turns retries into `409 Conflict` and violates the documented rollback contract. Catch `RuntimeException` as well, invoke `rollbackPartialImport(name, tok)`, and rethrow.

5. **`[BLOCK]` [PSPipelineRuntimeService.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L404-L410) — Unbounded `Blob.getBinaryStream().readAllBytes()` before `maxBodyBytes` check**
   `toBlobBytes` buffers the entire JDBC `Blob` onto the JVM heap via `in.readAllBytes()` before `binaryAdapter.toPayload(...)` enforces `maxBodyBytes` (default 1 MB). A large BLOB can OOM the server before the size check ever runs. Use a bounded read (e.g. `in.readNBytes(maxBodyBytes + 1)`) and fail closed immediately when the cap is exceeded.

---

### `[NON-BLOCKING]` Findings

6. **`[NON-BLOCKING]` [PipelinesAdaptor.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L5782-L5784) — Misleading 409 message for direct `PSNonUniqueException`**
   `updateApplicationMetadata` groups `PSNonUniqueException` with `PSLockedException | PSNotLockedException` and returns `"Application design is locked by another session"`, whereas a wrapped `PSNonUniqueException` at lines 5799–5803 returns `"Application request root already in use"`. Split `PSNonUniqueException` into its own `catch` with the request-root message.

7. **`[NON-BLOCKING]` [PSPipelineBinaryPath.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/binary/PSPipelineBinaryPath.java#L152-L170) & [PSPipelineRuntimeService.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L386-L391) — `requireSafeSqlIdentifier` allows dotted names for columns/params**
   `requireSafeSqlIdentifier` permits arbitrary dot-separated segments (`a.b.c`) for `sqlBlobColumn`, `sqlKeyColumn`, and `sqlKeyParam` despite the javadoc scoping `schema.table` to the table. If a qualified `sqlBlobColumn` (e.g. `docs.data`) is saved, JDBC returns column label `DATA`, causing `entry.getKey().equalsIgnoreCase(blobColumn)` to miss and return 404.

8. **`[NON-BLOCKING]` [PipelineBinaryResourceIr.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/model/PipelineBinaryResourceIr.java#L134-L139) — Locale-sensitive `toLowerCase()`**
   `resolvedContentDisposition()` calls `contentDisposition.trim().toLowerCase()` without `Locale.ROOT` (unlike `PSPipelineBinaryPath.requireSafeContentDisposition` and `PipelinesResource.binaryContentDisposition`).

9. **`[NON-BLOCKING]` [PipelineDetailPanel.tsx](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L1993-L2038) — Saved BIN-02/BIN-03 fields are not hydrated on panel open**
   `getPipelineIr` hydration populates HTTP tank, filter group, and result page fields, but does not populate `binarySqlTable`/`binarySqlBlobColumn`/`binarySqlKeyColumn`/`binarySqlKeyParam`/`binaryDisposition`/`binaryFilename` from an existing binary resource in IR, so reopening a configured resource displays blank inputs.


### LLM review (agy) — round 2

1 [BLOCK] (binary hydration state leak across resource switches) + 3
non-blocking — all fixed same-turn with a Vitest hydration test. Full
round-2 text:

> **Note:** `HEAD` currently equals `origin/main` (`cb8f1ca755`), so `git diff origin/main...HEAD` is empty; this review covers the uncommitted working-tree diff (22 modified files) and the 3 untracked files (`PipelineApplicationUpdateRequest.java`, `PSDeveloperPipelineNativeIrKeysTmxTest.java`, `developer-pipelines-native-ir-lifecycle.spec.js`) against `origin/main`.

### Findings

1. **[BLOCK]** [PipelineDetailPanel.tsx:2110-2140](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L2110-L2140) — **Binary editor IR hydration leaks state across resource switches and leaves stale `binaryPath` on SQL-only binary resources.**
   - When switching from a binary resource with SQL binding / disposition / filename to another existing resource in `ir.resources` where `match.binary` is absent, the `if (storedBinary)` guard skips resetting all binary state (`binaryPath`, `binaryContentType`, `binarySqlTable`, `binarySqlBlobColumn`, `binarySqlKeyColumn`, `binarySqlKeyParam`, `binaryDisposition`, `binaryFilename`). The previous resource's binary config remains in the form and can be accidentally saved onto the newly selected resource (contrasting with the HTTP headers/params and SQL tank sync effects directly above/below).
   - When `storedBinary` is present for a SQL-only binary resource (`storedBinary.path` is `null`/`undefined`), `if (storedBinary.path)` is false, so `binaryPath` stays stuck at `"pipeline-binary-fixture"` (or the previous resource's path) instead of clearing to `""`.
   - **Fix:** When `match` is found and `!storedBinary`, reset the binary fields to their defaults; when `storedBinary` is present without `path`, set `binaryPath` to `""`. Add a behavioral test in [PipelineDetailPanel.test.tsx](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/developer/PipelineDetailPanel.test.tsx) covering switching away from a binary resource and hydrating a SQL-only binary resource.

2. **[NON-BLOCKING]** [PipelinesAdaptor.java:5968-5972](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L5968-L5972) — `importNativeIr` does not walk the cause chain for wrapped `PSNonUniqueException` inside `catch (Exception e)` (unlike `updateApplicationMetadata` at [PipelinesAdaptor.java:5809-5818](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L5809-L5818)), so importing a Native IR whose `app.requestRoot` collides with an existing application's root directory will surface as HTTP 500 instead of HTTP 409.

3. **[NON-BLOCKING]** [PipelinesPanel.tsx:691-702](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/PipelinesPanel.tsx#L691-L702) — `DEV_MSG.PIPE_IR_IMPORT_HINT` and `DEV_MSG.PIPE_IR_IMPORT_EMPTY` refer to "Paste or choose" / "Choose or paste", but `irImportSection` only renders a `<textarea>` (no file picker), and the `<textarea>` has no `<label>` or `aria-label`.

4. **[NON-BLOCKING]** [PSPipelineRuntimeService.java:411-424](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L411-L424) — `toBlobBytes` does not call `blob.free()` in a `finally` block (ignoring `SQLFeatureNotSupportedException`/`SQLException`), and `maxBodyBytes + 1` would overflow if `maxBodyBytes` were configured to `Integer.MAX_VALUE`.


### LLM review (agy) — round 3

No [BLOCK] findings ("no actionable regressions"); 2 non-blocking nits
(SQL filename fallback, IR refresh after metadata save) — both fixed
same-turn. Full round-3 text:

Note: `git diff origin/main...HEAD` was empty because `HEAD` (`cb8f1ca755`) is at `origin/main` and all changes (22 modified files + 3 untracked files) are currently uncommitted in the working tree. The review below covers the full working-tree diff and untracked files against `origin/main`.

### Findings

**No `[BLOCK]` findings** — no actionable regressions.

- `[NON-BLOCKING]` [PSPipelineBinaryAdapter.java:141-144](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/binary/PSPipelineBinaryAdapter.java#L141-L144): In `toPayload(binary, contentType, path, bytes)`, when `binary.getFilename()` is blank, `filename` falls back to `binary.resolvedFilename()`, which derives a basename from `binary.getPath()` even when `retrieveSqlBlob` passed `path = null` (SQL BLOB binding taking precedence over a still-populated fixture path such as `pipeline-binary-fixture`). If `contentDisposition` is set without an explicit `filename`, the `Content-Disposition` header will advertise the unused fixture basename rather than the default `"pipeline"` fallback.
- `[NON-BLOCKING]` [PipelineDetailPanel.tsx:3965-3975](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L3965-L3975): `onSaveMetadata` updates `detail` in state after `PUT /services/pipelines/{idOrName}` succeeds, but does not refresh `ir` state; if the application already has a Native IR document, the in-memory IR view will show the prior `app.description` / `app.requestRoot` until reloaded even though `PipelinesAdaptor.syncNativeIrMetadata` updated it on disk.

### Summary
No actionable regressions. Backend runtime, REST/ApiBridge, WebUI, i18n (`DeveloperUi.tmx` + test), Playwright spec, `product-docs/8.2/admin/developer-pipelines.md`, Apache/Intersoft 2026 headers on new files, and cross-platform path handling are all complete and consistent with `AGENTS.md`.

---

## Rebase re-verification (lane A seat, 2026-12-18)

Branch was cherry-picked onto current `origin/main` (5 newer commits incl.
#8511/#8510 complexity refactors, #8515 nb locale) with no conflicts, then
re-verified end-to-end (full reactor package BUILD SUCCESS; WebUI Vitest
153 passed + tsc clean; product-docs smoke 65 pages). Fresh gates on the
rebased tip:

### Erlang static gate (mkd-code-review, machine-only, rebased tip)

## Summary

Machine analysis found **9** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 25 analyzed
- In-diff: 5 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineBinaryAdapterTest.java:79 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 79)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineBinaryAdapterTest.java:81 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 81)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:4014 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveBinaryResource` cognitive=30 (max 15), cyclomatic=30 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:5766 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateApplicationMetadata` cognitive=17 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:5906 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `importNativeIr` cognitive=23 (max 15), cyclomatic=23 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: rest/src/main/java/com/percussion/rest/pipelines/PipelineBinaryResource.java:152 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `requireWriteFields` cognitive=14 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1528` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2294` -- *Justification*: : adjudicated intentional (BIN-03, same (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2308` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon) — rebase round 1

1 [BLOCK] (spec activation poll must unwrap WRAP_ROOT_VALUE
ApplicationDetail + require enabled) — fixed same-turn, plus 2 non-blocking
correctness nits fixed same-turn (SQL key-param 400 phrasing; import
rollback after non-unique cause-walk). Targeted retest: system
PSPipelineBinaryAdapterTest 13 + sitemanage PipelinesAdaptorTest 286 green.
Full sanitized round-1 text:

### Review of `git diff origin/main...HEAD`

#### `[BLOCK]`

1. **[developer-pipelines-native-ir-lifecycle.spec.js:174-175](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/modules/perc-qa-automation/frontend/tests/developer-pipelines-native-ir-lifecycle.spec.js#L174-L175)** — Activation poll breaks on Jackson `WRAP_ROOT_VALUE` JSON.
   - `GET /Rhythmyx/services/pipelines/{name}` serializes `ApplicationDetail` (`@XmlRootElement(name = "ApplicationDetail")`) wrapped as `{"ApplicationDetail": {"active": true, ...}}` (see [pipelinesApi.ts:119](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/WebUI/src/main/ts/api/developer/pipelinesApi.ts#L119) and peer spec [developer-pipelines-security.spec.js:179](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/modules/perc-qa-automation/frontend/tests/developer-pipelines-security.spec.js#L179)).
   - Commit `da8cabbadc` changed the poll to `const d = await r.json(); return d.active === true;`. Because `d.active` is `undefined` on wrapped responses, `waitForFunction` will hang and time out after 60s on a live server.
   - **Fix:** Unwrap before checking `active`:
     ```js
     const d = await r.json();
     const detail = d && (d.ApplicationDetail || d.applicationDetail || d);
     return detail && detail.active === true;
     ```

---

#### `[NON-BLOCKING]`

1. **[PSPipelineRuntimeService.java:377-379](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L377-L379)** — Missing SQL BLOB key parameter maps to HTTP 404 instead of 400.
   - `retrieveSqlBlob` throws `new PSPipelineIrException("Binary SQL key parameter not found: " + keyParam)`. Because the message contains `"not found"`, [PipelinesAdaptor.java:1062](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L1062) (`toExecuteFailure` → `isNotFoundMessage`) translates a missing required query parameter into `404 Pipeline application or resource not found` instead of `400` naming the missing parameter.
   - **Fix:** Phrase as `"Binary SQL key parameter is required: " + keyParam` (so `toExecuteFailure` returns 400 with the message).

2. **[PipelinesAdaptor.java:5968-5977](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L5968-L5977)** — `rollbackPartialImport` runs before checking wrapped `PSNonUniqueException`.
   - In `importNativeIr`, the direct `catch (PSNonUniqueException | PSLockedException)` skips `rollbackPartialImport` (avoiding deleting an already-existing app on conflict), but `catch (Exception e)` invokes `rollbackPartialImport(name, tok)` *before* walking the cause chain for `PSNonUniqueException`. Under a concurrent-create race where `PSNonUniqueException` arrives wrapped in `PSServerException`, rolling back first could delete the competing request's app.
   - **Fix:** Check the cause chain for `PSNonUniqueException` before calling `rollbackPartialImport(name, tok)`.

### LLM review (agy / gemini-pro-orchestrator-neon) — rebase round 2

No [BLOCK] findings ("no actionable regressions"); 2 [NON-BLOCKING] nits
(import rollback-branch test coverage; stale binaryRetrievedFilename label
on resource switch) recorded as residuals. Full sanitized round-2 text:

**no actionable regressions** (0 `[BLOCK]` findings across `git diff origin/main...HEAD`, 26 files, 3 commits: `56b3cf2fad`, `da8cabbadc`, `747ca3b755`).

### `[NON-BLOCKING]` Findings

- **`[NON-BLOCKING]`** [PipelinesAdaptor.java:5973-5995](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L5973-L5995) — `importNativeIr` correctly checks for wrapped `PSNonUniqueException` before calling `rollbackPartialImport` and rolls back on both `PSPipelineIrException` and `RuntimeException` from `ir.save(doc)`, but those two error/rollback branches are not directly exercised in [PipelinesAdaptorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java).
- **`[NON-BLOCKING]`** [PipelineDetailPanel.tsx:2109-2150](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L2109-L2150) — The resource-switch IR hydration effect resets all edited binary config fields (`binaryPath`, `binarySql*`, `binaryDisposition`, `binaryFilename`), but leaves `binaryRetrievedFilename` from a previously retrieved resource until the next retrieve (preexisting `binaryBytes` has the same scope).

### Verified Against `AGENTS.md`
- **Runtime / Security / Contracts:** BIN-02 SQL BLOB query-param forwarding (`GET …/binary` -> `PipelinesAdaptor` -> `PSPipelineRuntimeService`), parameterized key binding, identifier validation (`PSPipelineBinaryPath.requireSafeSqlIdentifier` disallowing dotted column/param names), SQL-binding precedence over fixture path, bounded `Blob` stream reads (`maxBodyBytes + 1` with `blob.free()` in `finally`), and missing-key-param 400 mapping are all sound. BIN-03 `Content-Disposition` (`attachment`/`inline`, RFC 6266 + RFC 5987, no leaked fixture basename on SQL BLOB payloads) and APP-05 lifecycle (`updateApplicationMetadata` lock/conflict handling + IR sync, `promoteToNativeIr` no-clobber 409, `importNativeIr` create-only validation + rollback) match the documented contracts.
- **Cross-Platform & Headers:** All new files carry `Copyright (c) 2026 Intersoft Data Labs, Inc.` + Apache 2.0 headers; file I/O and tests use portable `Path` APIs; the RFC 6266 wire-literal suppression in [PipelinesResource.java:2292-2294](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java#L2292-L2294) is justified and recorded in [issue-8406-erlang.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/docs/ai-generated/code-reviews/issue-8406-erlang.md).
- **Change-Class Completeness:** Wire DTO (`PipelineApplicationUpdateRequest`), `IPipelinesAdaptor`, Spring test stub (`TestPipelinesAdaptor`), apibridge impl (`PipelinesAdaptor`), unit tests (`PSPipelineBinaryAdapterTest`, `PipelinesResourceTest`, `PipelinesAdaptorTest`), WebUI + Vitest tests, i18n (`DeveloperUi.tmx` + `PSDeveloperPipelineNativeIrKeysTmxTest`), Playwright spec (`developer-pipelines-native-ir-lifecycle.spec.js`), and `product-docs/8.2/admin/developer-pipelines.md` are all present and consistent. No agent rule files were modified.

### C5 live-proof rounds + summary-refresh fix (lane A cell)

Playwright runs 1-2 on the isolated H2 cell (`perc-matrix-cms-h2-lanea8406`,
`qa-rebuild-chain --then-qa-up`, qa-health healthy) exposed a preexisting
product bug blocking this slice's acceptance: after Enable, binary retrieve
and Start kept answering "Application is disabled" for minutes, although
object-store XML + native IR both said enabled=true and detail reported
enabled+active. Root cause: `PSServerXmlObjectStore.saveApplication` only
refreshed the cached `PSApplicationSummary` on rename/new; non-rename saves
left `summary.enabled` stale for every gate reading
`getApplicationSummaryObjects`. Fixed in `fc9d26a492` (+ behavioral test)
with the agy round-3 guard nit in the following commit. Spec polling now
also polls the gated binary endpoint itself until 200 (see spec comments);
final UI retrieve assertions unchanged.

Fresh gates on the fixed tip: mkd-code-review machine-only — 0 blocking,
approve (sanitized below). agy round 3 — no [BLOCK] findings, 2
[NON-BLOCKING] nits fixed same-turn. Full reactor post-fix: system 3710 /
rest 2282 / sitemanage 5502 / perc-i18n 320, Failures: 0.

## Summary

Machine analysis found **10** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 27 analyzed
- In-diff: 5 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineBinaryAdapterTest.java:79 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 79)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineBinaryAdapterTest.java:81 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 81)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:4014 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveBinaryResource` cognitive=30 (max 15), cyclomatic=30 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:5766 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateApplicationMetadata` cognitive=17 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:5906 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `importNativeIr` cognitive=23 (max 15), cyclomatic=23 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: rest/src/main/java/com/percussion/rest/pipelines/PipelineBinaryResource.java:152 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `requireWriteFields` cognitive=14 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: system/src/main/java/com/percussion/design/objectstore/server/PSServerXmlObjectStore.java:1268 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `saveApplication` cognitive=16 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1528` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2294` -- *Justification*: : adjudicated intentional (BIN-03, same (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2308` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon) — round 3 (fixed tip)

No actionable regressions (`[BLOCK]` findings: **0**).

All in-diff changes across `system/`, `rest/`, `projects/sitemanage/`, `WebUI/`, `modules/perc-i18n/`, `modules/perc-qa-automation/`, and `product-docs/` are sound: SQL BLOB identifiers are strictly validated and key values are parameterized with bounded `Blob` reads, `Content-Disposition` / filename handling sanitizes header values, Native IR promote/import/metadata-edit enforce admin + lock + rollback/conflict invariants, `PSServerXmlObjectStore.saveApplication` refreshes cached summaries on non-rename saves, new files carry the 2026 Intersoft Data Labs Apache header, and behavioral unit/TMX/Playwright tests + product docs accompany the changes.

### Minor observations

- **[NON-BLOCKING]** [PipelinesResource.java:2269-2279](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java#L2269-L2279) — `binaryContentDisposition` was inserted between `contentDispositionAttachment` and its Javadoc, leaving two consecutive `/** ... */` blocks above `binaryContentDisposition` and none directly above `contentDispositionAttachment`.
- **[NON-BLOCKING]** [PSServerXmlObjectStore.java:1360-1368](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-145541/system/src/main/java/com/percussion/design/objectstore/server/PSServerXmlObjectStore.java#L1360-L1368) — When `renameApp` is `true`, `applyApplicationRename` already calls `appSums.addSummary(app, false)`, so `if (!isNewApp && !renameApp)` would avoid a redundant (though idempotent) summary rebuild.
